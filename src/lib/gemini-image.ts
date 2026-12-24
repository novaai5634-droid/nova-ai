/**
 * gemini-image.ts — تعديل الصور عبر Google AI Studio (Gemini image)
 * -------------------------------------------------------------------
 * كيستعمل المتغير الموجود ديجا `Gemini` (ولا GEMINI_API_KEY).
 * إلا كان الـ free tier مفعّل على الموديل ⇒ حصة كبيرة بلا فلوس (rate-limit برك).
 * إلا كان خاصو billing ⇒ كيرجع خطأ واضح و الكود كيدوز للمزوّد اللي موراه.
 */

const KEYS = [
  "GEMINI_API_KEY",
  "Gemini",
  "GOOGLE_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "GEMINI",
];

export function geminiKey(): string {
  for (const k of KEYS) {
    const v = (process.env[k] ?? "").trim();
    if (v) return v;
  }
  return "";
}

export function geminiEnabled(): boolean {
  return Boolean(geminiKey()) && (process.env.GEMINI_IMAGE_ENABLED ?? "1").trim() !== "0";
}

export function geminiModel(): string {
  return process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-3.1-flash-lite-image";
}

function parse(dataUrl: string): { mime: string; b64: string } | null {
  const m = /^data:([^;,]+);base64,(.+)$/s.exec(dataUrl);
  if (!m) return null;
  return { mime: m[1], b64: m[2] };
}

export type GeminiResult =
  | { ok: true; dataUrl: string; model: string }
  | { ok: false; reason: string };

export async function editWithGemini(imageDataUrl: string, prompt: string): Promise<GeminiResult> {
  const key = geminiKey();
  if (!key) return { ok: false, reason: "gemini: not_configured" };
  const parsed = parse(imageDataUrl);
  if (!parsed) return { ok: false, reason: "gemini: bad_image" };

  const model = geminiModel();
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt.slice(0, 1200) },
                { inline_data: { mime_type: parsed.mime, data: parsed.b64 } },
              ],
            },
          ],
          generationConfig: { responseModalities: ["IMAGE"] },
        }),
      },
    );
    const text = await res.text();
    if (!res.ok) return { ok: false, reason: `gemini: HTTP ${res.status} ${text.slice(0, 200)}` };

    let j: unknown;
    try {
      j = JSON.parse(text);
    } catch {
      return { ok: false, reason: "gemini: bad json" };
    }
    type Part = { inlineData?: { data?: string; mimeType?: string }; inline_data?: { data?: string; mime_type?: string } };
    const parts: Part[] =
      ((j as { candidates?: { content?: { parts?: Part[] } }[] }).candidates?.[0]?.content?.parts ?? []);
    for (const p of parts) {
      const d = p.inlineData ?? p.inline_data;
      const b64 = d?.data;
      if (b64) {
        const mime = (p.inlineData?.mimeType ?? p.inline_data?.mime_type ?? "image/png").split(";")[0];
        return { ok: true, dataUrl: `data:${mime};base64,${b64}`, model: `google/${model}` };
      }
    }
    return { ok: false, reason: `gemini: no image ${text.slice(0, 160)}` };
  } catch (e) {
    return { ok: false, reason: `gemini: ${e instanceof Error ? e.message : "network"}` };
  }
}
