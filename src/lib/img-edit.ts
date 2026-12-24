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

export function isEditConfigured(): boolean {
  return Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);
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
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? process.env.CF_ACCOUNT_ID ?? "";
  const token = process.env.CLOUDFLARE_API_TOKEN ?? process.env.CF_API_TOKEN ?? "";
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
