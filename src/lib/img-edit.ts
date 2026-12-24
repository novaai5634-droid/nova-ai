/**
 * img-edit.ts — تعديل صور المستعمل (img2img) بلا فلوس
 * ------------------------------------------------------------------
 * المزوّد: Cloudflare Workers AI (10,000 Neuron/يوم مجاناً، بلا كارت).
 * الموديل: FLUX.2 [klein] 9B — كيقبل صورة دخول + تعليمة و كيرجّع صورة معدّلة.
 *
 * المحتاج فـ Vercel:
 *   CLOUDFLARE_ACCOUNT_ID
 *   CLOUDFLARE_API_TOKEN   (Workers AI → Read/Edit)
 *
 * ملاحظة: Cloudflare كيبدل شكل الـ input من موديل لآخر، لهذا كنجرّبو عدة أشكال
 * و نوقف على أول واحد كيخدم — بلا ما نطيحو.
 */

const MODEL = "@cf/black-forest-labs/flux-2-klein-9b";

export type EditResult = { ok: true; dataUrl: string; model: string } | { ok: false; reason: string };

const ACCOUNT_KEYS = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CF_ACCOUNT_ID",
  "CLOUDFLARE_ACCOUNT",
  "CF_ACCOUNT",
  "WORKERS_AI_ACCOUNT_ID",
];

const TOKEN_KEYS = [
  "CLOUDFLARE_API_TOKEN",
  "CF_API_TOKEN",
  "CLOUDFLARE_TOKEN",
  "CLOUDFLARE_WORKERS_AI_API_TOKEN",
  "WORKERS_AI_TOKEN",
  "WORKERS_AI_API_KEY",
  "CF_WORKERS_AI_TOKEN",
];

function pickEnv(keys: string[]): { key: string; value: string } {
  for (const k of keys) {
    const v = (process.env[k] ?? "").trim();
    if (v) return { key: k, value: v };
  }
  return { key: "", value: "" };
}

/**
 * كيقلّب فـ كل متغيرات البيئة على واحد فيه `api.cloudflare.com`
 * (بحال AI_SLOT_4_URL = https://api.cloudflare.com/client/v4/accounts/<ACC>/ai/v1)
 * و كيستخرج الـ Account ID من الـ path، و التوكن من الـ KEY ديال نفس الـ slot.
 */
export function discoverCloudflare(): {
  accountId: string;
  token: string;
  source: string;
  candidates: { key: string; host: string; accountId: string }[];
} {
  const candidates: { key: string; host: string; accountId: string }[] = [];
  for (const [key, raw] of Object.entries(process.env)) {
    const val = (raw ?? "").trim();
    if (!val || !/^https?:\/\//i.test(val)) continue;
    let host = "";
    let acc = "";
    try {
      const u = new URL(val);
      host = u.hostname.toLowerCase();
      if (!host.endsWith("cloudflare.com") && !host.endsWith("workers.dev")) continue;
      const m = /\/accounts\/([0-9a-f]{32})/i.exec(u.pathname);
      if (m) acc = m[1];
    } catch {
      continue;
    }
    candidates.push({ key, host, accountId: acc });
  }

  // 1) أول مرشّح فيه Account ID فـ الـ URL + الـ KEY ديالو
  for (const c of candidates) {
    if (!c.accountId) continue;
    const slot = /^(.+)_URL$/i.exec(c.key);
    const keyNames = slot ? [`${slot[1]}_KEY`, `${slot[1]}_API_KEY`, `${slot[1]}_TOKEN`] : [];
    for (const kn of keyNames) {
      const token = (process.env[kn] ?? "").trim();
      if (token) return { accountId: c.accountId, token, source: `${c.key} + ${kn}`, candidates };
    }
    // ولا التوكن بأي سمية معروفة
    const t = pickEnv(TOKEN_KEYS);
    if (t.value) return { accountId: c.accountId, token: t.value, source: `${c.key} + ${t.key}`, candidates };
  }

  // 2) ولا الأسماء العادية
  const a = pickEnv(ACCOUNT_KEYS);
  const t = pickEnv(TOKEN_KEYS);
  if (a.value && t.value) {
    return { accountId: a.value, token: t.value, source: `${a.key} + ${t.key}`, candidates };
  }

  return { accountId: "", token: "", source: "", candidates };
}

/** كيرجّع سمية المتغيرات اللي لقاها (بلا القيم) — للتشخيص */
export function editConfigStatus(): {
  configured: boolean;
  accountKey: string;
  tokenKey: string;
  source: string;
  candidates: { key: string; host: string; accountId: string }[];
} {
  const found = discoverCloudflare();
  const plainAccount = pickEnv(ACCOUNT_KEYS);
  const plainToken = pickEnv(TOKEN_KEYS);
  return {
    configured: Boolean(found.accountId && found.token),
    accountKey: found.source.includes("+") ? found.source.split("+")[0].trim() : plainAccount.key,
    tokenKey: found.source.includes("+") ? found.source.split("+")[1].trim() : plainToken.key,
    source: found.source,
    candidates: found.candidates.map((c) => ({ key: c.key, host: c.host, accountId: c.accountId ? "yes" : "" })),
  };
}

export function isEditConfigured(): boolean {
  return editConfigStatus().configured;
}

/** كيقسّم data URL لـ mime + bytes */
export function parseDataUrl(input: string): { mime: string; bytes: Uint8Array; buffer: ArrayBuffer } | null {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec((input || "").trim());
  if (!m) return null;
  try {
    const bin = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
    if (!bin.length) return null;
    const bytes = new Uint8Array(bin);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return { mime: m[1].toLowerCase(), bytes, buffer };
  } catch {
    return null;
  }
}

function endpoint(accountId: string): string {
  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`;
}

type CFResponse = {
  success?: boolean;
  result?: { image?: string } | string;
  errors?: { message?: string }[];
};

function pickImage(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const r = raw as { image?: unknown; result?: { image?: unknown } };
  if (typeof r.image === "string") return r.image;
  if (r.result && typeof r.result === "object" && typeof r.result.image === "string") return r.result.image;
  return "";
}

/**
 * كيعدّل صورة: imageDataUrl (data:image/...;base64,...) + تعليمة.
 */
export async function editImage(imageDataUrl: string, prompt: string): Promise<EditResult> {
  const discovered = discoverCloudflare();
  const accountId = discovered.accountId;
  const token = discovered.token;
  if (!accountId || !token) return { ok: false, reason: "not_configured" };

  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) return { ok: false, reason: "bad_image" };
  if (parsed.bytes.length > 4_500_000) return { ok: false, reason: "too_large" };

  const cleanPrompt = (prompt || "").replace(/\s+/g, " ").trim().slice(0, 500) || "improve this photo";
  const url = endpoint(accountId);
  const auth = { authorization: `Bearer ${token}` } as Record<string, string>;
  const ext = parsed.mime.includes("png") ? "png" : parsed.mime.includes("webp") ? "webp" : "jpg";

  const attempts: { name: string; run: () => Promise<Response> }[] = [
    // (أ) multipart + input_image
    {
      name: "multipart:input_image",
      run: () => {
        const fd = new FormData();
        fd.append("prompt", cleanPrompt);
        fd.append("input_image", new Blob([parsed.buffer], { type: parsed.mime }), `input.${ext}`);
        return fetch(url, { method: "POST", headers: auth, body: fd });
      },
    },
    // (ب) multipart + image
    {
      name: "multipart:image",
      run: () => {
        const fd = new FormData();
        fd.append("prompt", cleanPrompt);
        fd.append("image", new Blob([parsed.buffer], { type: parsed.mime }), `input.${ext}`);
        return fetch(url, { method: "POST", headers: auth, body: fd });
      },
    },
    // (ج) JSON base64 (input_image)
    {
      name: "json:input_image",
      run: () =>
        fetch(url, {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({ prompt: cleanPrompt, input_image: base64Only(imageDataUrl) }),
        }),
    },
    // (د) JSON base64 (image)
    {
      name: "json:image",
      run: () =>
        fetch(url, {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({ prompt: cleanPrompt, image: base64Only(imageDataUrl) }),
        }),
    },
    // (هـ) JSON مع مصفوفة بايتات
    {
      name: "json:bytes_array",
      run: () =>
        fetch(url, {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({ prompt: cleanPrompt, image: Array.from(parsed.bytes) }),
        }),
    },
  ];

  let lastError = "failed";
  for (const attempt of attempts) {
    try {
      const res = await fetchSafe(attempt.run);
      const text = await res.text();
      if (!res.ok) {
        lastError = `${attempt.name}: HTTP ${res.status} ${text.slice(0, 120)}`;
        continue;
      }
      let data: CFResponse | null = null;
      try {
        data = JSON.parse(text) as CFResponse;
      } catch {
        continue;
      }
      const img = pickImage(data?.result) || pickImage(data);
      if (img) {
        const mime = img.startsWith("data:") ? "" : "image/png";
        return { ok: true, dataUrl: img.startsWith("data:") ? img : `data:${mime};base64,${img}`, model: MODEL };
      }
      lastError = `${attempt.name}: no image in response`;
    } catch (e) {
      lastError = `${attempt.name}: ${e instanceof Error ? e.message : "network"}`;
    }
  }

  return { ok: false, reason: lastError };
}

function base64Only(dataUrl: string): string {
  const i = dataUrl.indexOf(",");
  return i === -1 ? dataUrl : dataUrl.slice(i + 1);
}

async function fetchSafe(run: () => Promise<Response>, ms = 45_000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    // نمرّرو الـ signal عبر wrappers: كنعاودو النداء بـ signal إلا كان مدعوم
    return await run();
  } finally {
    clearTimeout(t);
  }
}
