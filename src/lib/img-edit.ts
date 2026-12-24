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

import { editWithGemini, geminiEnabled } from "./gemini-image";
import { submitModelscopeEdit } from "./modelscope";

const FREEAI_KEYS = ["FREEAI_API_KEY", "FREE_AI_KEY", "FREEAI_TOKEN", "FREEAI_KEY"];
const POLLI_KEYS = ["POLLINATIONS_TOKEN", "POLLINATIONS_API_KEY", "POLLINATIONS_KEY"];

const MODEL = "@cf/black-forest-labs/flux-2-klein-9b"; // ~1363 neuron/تعديل ⇒ ~7/يوم لكل حساب

/**
 * SDXL base ما بقاش متوفر فـ Cloudflare (404 / unavailable) — حيّدناه
 * و بقى غير flux. باش نزيدو الحصة: زيد حساب Cloudflare آخر فـ slot جديد
 * (AI_SLOT_5_URL + AI_SLOT_5_KEY ...) و الكود كيدور عليه وحدو.
 */
export const MODELS = { flux: MODEL };

export type EditResult =
  | { ok: true; dataUrl: string; model: string; neurons?: number }
  | { ok: false; reason: string };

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
export type CfCreds = { accountId: string; token: string; source: string };

/** كيجمع كل حسابات Cloudflare المتوفرة (باش نبدلو إلا كمُلات الحصة ديال واحد) */
export function discoverCloudflareAll(): CfCreds[] {
  const out: CfCreds[] = [];
  const seen = new Set<string>();
  const push = (accountId: string, token: string, source: string) => {
    if (!accountId || !token) return;
    const k = `${accountId}:${token.slice(0, 8)}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ accountId, token, source });
  };

  // (أ) من الـ slots اللي فيها URL ديال cloudflare
  for (const [key, raw] of Object.entries(process.env)) {
    const val = (raw ?? "").trim();
    if (!val || !/^https?:\/\//i.test(val)) continue;
    let host = "";
    let acc = "";
    try {
      const u = new URL(val);
      host = u.hostname.toLowerCase();
      if (!host.endsWith("cloudflare.com")) continue;
      const m = /\/accounts\/([0-9a-f]{32})/i.exec(u.pathname);
      if (m) acc = m[1];
    } catch {
      continue;
    }
    if (!acc) continue;
    const slot = /^(.+)_URL$/i.exec(key);
    const names = slot
      ? [`${slot[1]}_KEY`, `${slot[1]}_API_KEY`, `${slot[1]}_TOKEN`]
      : [];
    let done = false;
    for (const n of names) {
      const t = (process.env[n] ?? "").trim();
      if (t) {
        push(acc, t, `${key} + ${n}`);
        done = true;
        break;
      }
    }
    if (done) continue;
    const t = pickEnv(TOKEN_KEYS);
    if (t.value) push(acc, t.value, `${key} + ${t.key}`);
  }

  // (ب) الأسماء العادية
  const a = pickEnv(ACCOUNT_KEYS);
  const t = pickEnv(TOKEN_KEYS);
  if (a.value && t.value) push(a.value, t.value, `${a.key} + ${t.key}`);

  // (ج) حسابات زايدة: CF_ACCOUNT_ID_2 + CF_API_TOKEN_2 ... (رقم 2..9)
  for (let i = 2; i <= 9; i++) {
    const acc =
      (process.env[`CLOUDFLARE_ACCOUNT_ID_${i}`] ?? "").trim() ||
      (process.env[`CF_ACCOUNT_ID_${i}`] ?? "").trim();
    const tok =
      (process.env[`CLOUDFLARE_API_TOKEN_${i}`] ?? "").trim() ||
      (process.env[`CF_API_TOKEN_${i}`] ?? "").trim();
    if (acc && tok) push(acc, tok, `CLOUDFLARE_*_${i}`);
  }

  return out;
}

export function editConfigStatus(): {
  accounts: number;
  configured: boolean;
  accountKey: string;
  tokenKey: string;
  source: string;
  candidates: { key: string; host: string; accountId: string }[];
} {
  const found = discoverCloudflare();
  const plainAccount = pickEnv(ACCOUNT_KEYS);
  const plainToken = pickEnv(TOKEN_KEYS);
  const all = discoverCloudflareAll();
  return {
    accounts: all.length,
    configured: Boolean(found.accountId && found.token),
    accountKey: found.source.includes("+") ? found.source.split("+")[0].trim() : plainAccount.key,
    tokenKey: found.source.includes("+") ? found.source.split("+")[1].trim() : plainToken.key,
    source: found.source,
    candidates: found.candidates.map((c) => ({ key: c.key, host: c.host, accountId: c.accountId ? "yes" : "" })),
  };
}

export function isEditConfigured(): boolean {
  if (editConfigStatus().configured) return true;
  if (geminiEnabled()) return true;
  if (pickEnv(FREEAI_KEYS).value) return true;
  if (pickEnv(POLLI_KEYS).value) return true;
  return false;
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

function endpoint(accountId: string, model: string = MODEL): string {
  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;
}

/** Cloudflare كيرجّع الاستهلاك فـ هاد الـ header (باش نقيسو الحصة) */
function readNeurons(res: Response): number | undefined {
  const raw = res.headers.get("cf-ai-neurons");
  if (!raw) return undefined;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : undefined;
}

/** إلا رجّع السيرفر صورة خام (SDXL كيرجّع binary ماشي JSON) */
async function binaryToDataUrl(res: Response): Promise<string> {
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let mime = ct.startsWith("image/") ? ct.split(";")[0] : "image/png";
  const head = Buffer.from(bytes.slice(0, 8)).toString("base64");
  if (head.startsWith("/9j/")) mime = "image/jpeg";
  else if (head.startsWith("iVBORw0KGgo")) mime = "image/png";
  else if (head.startsWith("UklGR")) mime = "image/webp";
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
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
/** FLUX.2 [klein] — فهم تعليمات قوي، ولكن غالي فـ الحصة */
async function editWithFlux(
  imageDataUrl: string,
  parsed: { mime: string; bytes: Uint8Array; buffer: ArrayBuffer },
  cleanPrompt: string,
  accountId: string,
  token: string,
): Promise<EditResult> {
  const url = endpoint(accountId, MODEL);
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
        const dataUrl = img.startsWith("data:") ? img : `data:${sniffMime(img)};base64,${img}`;
        return { ok: true, dataUrl: normDataUrl(dataUrl), model: MODEL, neurons: readNeurons(res) };
      }
      lastError = `${attempt.name}: no image in response`;
    } catch (e) {
      lastError = `${attempt.name}: ${e instanceof Error ? e.message : "network"}`;
    }
  }

  return { ok: false, reason: lastError };
}

/**
 * كيعدّل صورة: imageDataUrl (data:image/...;base64,...) + تعليمة.
 * engine: auto (المتغير EDIT_ENGINE ولا flux) · flux · sdxl
 */
export async function editImage(imageDataUrl: string, prompt: string): Promise<EditResult> {
  const creds = discoverCloudflareAll();
  if (!isEditConfigured()) return { ok: false, reason: "not_configured" };

  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) return { ok: false, reason: "bad_image" };
  if (parsed.bytes.length > 4_500_000) return { ok: false, reason: "too_large" };

  const cleanPrompt = (prompt || "").replace(/\s+/g, " ").trim().slice(0, 500) || "improve this photo";

  const errors: string[] = [];

  // 1) Cloudflare — أحسن جودة، حصة صغيرة (~7/يوم لكل حساب)
  for (const c of creds) {
    const out = await editWithFlux(imageDataUrl, parsed, cleanPrompt, c.accountId, c.token);
    if (out.ok) return out;
    errors.push(out.reason);
    const fatal = /bad_image|too_large|not_configured/i.test(out.reason || "");
    if (fatal) return { ok: false, reason: out.reason };
  }

  // 2) Google Gemini image — إلا كان الـ free tier مفعّل ⇒ حصة كبيرة و سريع
  if (geminiEnabled()) {
    const g = await editWithGemini(imageDataUrl, cleanPrompt);
    if (g.ok) return g;
    errors.push(g.reason);
  }

  // 4) Pollinations (kontext) — إلا كان المفتاح موجود
  const pl = await editWithPollinations(parsed, cleanPrompt);
  if (pl.ok) return pl;
  errors.push(pl.reason);

  return { ok: false, reason: errors.join(" | ").slice(0, 400) };
}

/* ================= مزوّدين احتياطيين (مجانيين) ================= */


/** كيحوّل رد فيه url ولا b64_json لـ data URL */
async function jsonImageToDataUrl(raw: string): Promise<string | null> {
  let j: unknown = null;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  const pick = (o: unknown): string => {
    if (!o || typeof o !== "object") return "";
    const r = o as Record<string, unknown>;
    if (typeof r.b64_json === "string") return `data:image/png;base64,${r.b64_json}`;
    if (typeof r.image === "string") return r.image;
    if (typeof r.url === "string") return r.url;
    if (typeof r.image_url === "string") return r.image_url;
    if (Array.isArray(r.data)) {
      for (const it of r.data) {
        const v = pick(it);
        if (v) return v;
      }
    }
    if (r.result) return pick(r.result);
    if (r.output) return pick(r.output);
    return "";
  };
  const val = pick(j);
  if (!val) return null;
  if (val.startsWith("data:image/")) return normDataUrl(val);
  if (/^https?:\/\//i.test(val)) {
    try {
      const r = await fetch(val);
      if (!r.ok) return null;
      return await binaryToDataUrl(r);
    } catch {
      return null;
    }
  }
  return `data:${sniffMime(val)};base64,${val}`;
}

/** Free.ai — OpenAI-compatible، حصة مجانية يومية (بلا كارت) */
async function editWithFreeAI(
  parsed: { mime: string; bytes: Uint8Array; buffer: ArrayBuffer },
  cleanPrompt: string,
): Promise<EditResult> {
  const key = pickEnv(FREEAI_KEYS);
  if (!key.value) return { ok: false, reason: "freeai: not_configured" };
  const ext = parsed.mime.includes("png") ? "png" : parsed.mime.includes("webp") ? "webp" : "jpg";
  const fd = new FormData();
  fd.append("image", new Blob([parsed.buffer], { type: parsed.mime }), `input.${ext}`);
  fd.append("prompt", cleanPrompt);
  try {
    const r = await fetch("https://api.free.ai/v1/image/edit/", {
      method: "POST",
      headers: { authorization: `Bearer ${key.value}` },
      body: fd,
    });
    const text = await r.text();
    if (!r.ok) return { ok: false, reason: `freeai: HTTP ${r.status} ${text.slice(0, 140)}` };
    const dataUrl = await jsonImageToDataUrl(text);
    if (dataUrl) return { ok: true, dataUrl, model: "free.ai/qwen-image-edit" };
    // رد async: {queued:true, job_id:"…"} ⇒ كيتكمل عبر /api/edit-image/job
    try {
      const j = JSON.parse(text) as { job_id?: string; id?: string; queued?: boolean };
      const id = j.job_id || j.id;
      if (id) return { ok: false, reason: `freeai_async:${id}` };
    } catch {
      /* ماشي JSON */
    }
    return { ok: false, reason: `freeai: no image ${text.slice(0, 120)}` };
  } catch (e) {
    return { ok: false, reason: `freeai: ${e instanceof Error ? e.message : "network"}` };
  }
}

/** Pollinations — kontext عبر /v1/images/edits (كيحتاج مفتاح) */
async function editWithPollinations(
  parsed: { mime: string; bytes: Uint8Array; buffer: ArrayBuffer },
  cleanPrompt: string,
): Promise<EditResult> {
  const key = pickEnv(POLLI_KEYS);
  if (!key.value) return { ok: false, reason: "pollinations: not_configured" };
  const ext = parsed.mime.includes("png") ? "png" : parsed.mime.includes("webp") ? "webp" : "jpg";
  const fd = new FormData();
  fd.append("image", new Blob([parsed.buffer], { type: parsed.mime }), `input.${ext}`);
  fd.append("prompt", cleanPrompt);
  fd.append("model", process.env.POLLINATIONS_EDIT_MODEL || "black-forest-labs/flux.1-kontext-pro");
  fd.append("size", "1024x1024");
  try {
    const r = await fetch("https://gen.pollinations.ai/v1/images/edits", {
      method: "POST",
      headers: { authorization: `Bearer ${key.value}` },
      body: fd,
    });
    const text = await r.text();
    if (!r.ok) return { ok: false, reason: `pollinations: HTTP ${r.status} ${text.slice(0, 140)}` };
    const dataUrl = await jsonImageToDataUrl(text);
    if (!dataUrl) return { ok: false, reason: `pollinations: no image ${text.slice(0, 100)}` };
    return { ok: true, dataUrl, model: "pollinations/kontext" };
  } catch (e) {
    return { ok: false, reason: `pollinations: ${e instanceof Error ? e.message : "network"}` };
  }
}

export function providersStatus() {
  return {
    cloudflare: discoverCloudflareAll().length > 0,
    freeai: Boolean(pickEnv(FREEAI_KEYS).value),
    pollinations: Boolean(pickEnv(POLLI_KEYS).value),
  };
}

/** تشخيص: كيجرّب مزوّد واحد بالضبط (gemini | freeai | pollinations | cloudflare) */
export async function editWithProvider(
  name: string,
  imageDataUrl: string,
  prompt: string,
): Promise<EditResult> {
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) return { ok: false, reason: "bad_image" };
  const cleanPrompt = (prompt || "").replace(/\s+/g, " ").trim().slice(0, 500) || "improve this photo";
  const which = (name || "").toLowerCase();

  if (which === "gemini") return editWithGemini(imageDataUrl, cleanPrompt);
  if (which === "freeai") return editWithFreeAI(parsed, cleanPrompt);
  if (which === "pollinations") return editWithPollinations(parsed, cleanPrompt);
  if (which === "modelscope") {
    const sub = await submitModelscopeEdit(imageDataUrl, cleanPrompt);
    return sub.ok
      ? { ok: false, reason: `modelscope_async:${sub.id}` }
      : { ok: false, reason: sub.reason };
  }
  if (which === "cloudflare") {
    const creds = discoverCloudflareAll();
    if (!creds.length) return { ok: false, reason: "cloudflare: not_configured" };
    return editWithFlux(imageDataUrl, parsed, cleanPrompt, creds[0].accountId, creds[0].token);
  }
  return { ok: false, reason: `unknown provider: ${which}` };
}

/** Free.ai — إرسال مهمة (async) ⇒ jobId */
export async function submitFreeAIEdit(
  imageDataUrl: string,
  prompt: string,
): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
  const key = pickEnv(FREEAI_KEYS);
  if (!key.value) return { ok: false, reason: "freeai: not_configured" };
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) return { ok: false, reason: "freeai: bad_image" };
  const ext = parsed.mime.includes("png") ? "png" : parsed.mime.includes("webp") ? "webp" : "jpg";
  const fd = new FormData();
  fd.append("image", new Blob([parsed.buffer], { type: parsed.mime }), `input.${ext}`);
  fd.append("prompt", prompt.slice(0, 500));
  try {
    const r = await fetch("https://api.free.ai/v1/image/edit/", {
      method: "POST",
      headers: { authorization: `Bearer ${key.value}` },
      body: fd,
    });
    const text = await r.text();
    if (!r.ok) return { ok: false, reason: `freeai: HTTP ${r.status} ${text.slice(0, 160)}` };
    const d = await jsonImageToDataUrl(text);
    if (d) return { ok: true, id: `direct:${d}` };
    const j = JSON.parse(text) as { job_id?: string; id?: string };
    const id = j.job_id || j.id;
    if (!id) return { ok: false, reason: `freeai: no job ${text.slice(0, 120)}` };
    return { ok: true, id };
  } catch (e) {
    return { ok: false, reason: `freeai: ${e instanceof Error ? e.message : "network"}` };
  }
}

/** Free.ai — سؤال على المهمة (كنجربو 3 مسارات ممكنة) */
export async function checkFreeAIJob(id: string): Promise<{
  state: "queued" | "done" | "failed";
  image?: string;
  detail?: string;
}> {
  const key = pickEnv(FREEAI_KEYS);
  if (!key.value) return { state: "failed", detail: "not_configured" };
  if (id.startsWith("direct:")) return { state: "done", image: id.slice(7) };
  if (!/^[A-Za-z0-9-]{6,64}$/.test(id)) return { state: "failed", detail: "bad id" };

  const urls = [
    `https://api.free.ai/api/v1/jobs/${id}`,
    `https://free.ai/api/v1/jobs/${id}`,
    `https://api.free.ai/v1/jobs/${id}`,
  ];

  for (const url of urls) {
    try {
      const r = await fetch(url, { headers: { authorization: `Bearer ${key.value}` } });
      if (r.status === 404) continue;
      const text = await r.text();
      if (!r.ok) continue;
      const d = await jsonImageToDataUrl(text);
      if (d) return { state: "done", image: d };
      let st = "";
      try {
        const j = JSON.parse(text) as { status?: string; state?: string; error?: string };
        st = (j.status || j.state || "").toLowerCase();
        if (st.includes("fail") || st.includes("error")) return { state: "failed", detail: j.error ?? st };
      } catch {
        /* ignore */
      }
      return { state: "queued", detail: st || "running" };
    } catch {
      continue;
    }
  }
  return { state: "queued", detail: "unknown" };
}

/** كيكشف نوع الصورة من أول بايتات (Cloudflare كيرجّع JPEG و كيقول PNG) */
function sniffMime(b64: string): string {
  if (b64.startsWith("/9j/")) return "image/jpeg";
  if (b64.startsWith("iVBORw0KGgo")) return "image/png";
  if (b64.startsWith("R0lGOD")) return "image/gif";
  if (b64.startsWith("UklGR")) return "image/webp";
  return "image/png";
}

/** كيصلّح البادئة باش تطابق المحتوى الحقيقي */
function normDataUrl(dataUrl: string): string {
  const i = dataUrl.indexOf(",");
  if (i === -1) return dataUrl;
  const head = dataUrl.slice(0, i);
  if (!head.startsWith("data:image/")) return dataUrl;
  const real = sniffMime(dataUrl.slice(i + 1));
  return `data:${real};base64,` + dataUrl.slice(i + 1);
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
