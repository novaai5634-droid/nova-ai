/**
 * modelscope.ts — تعديل الصور عبر ModelScope API-Inference (أكبر حصة مجانية)
 * -------------------------------------------------------------------------
 * Qwen-Image-Edit: تعديل بالتعليمات، جودة عالية، ~250 استدعاء/يوم مجاناً
 * (200 + 50 م Credit يومياً). كيخدم بوضع async: submit ⇒ task_id ⇒ poll.
 *
 * المحتاج فـ Vercel: MODELSCOPE_API_KEY  (token من modelscope.cn)
 * اختياري: MODELSCOPE_EDIT_MODEL (افتراضي Qwen/Qwen-Image-Edit-2509)
 */

const BASE = process.env.MODELSCOPE_BASE_URL?.trim() || "https://api-inference.modelscope.cn";

function key(): string {
  return (
    process.env.MODELSCOPE_API_KEY?.trim() ||
    process.env.MODELSCOPE_TOKEN?.trim() ||
    process.env.MODELSCOPE_SDK_TOKEN?.trim() ||
    ""
  ).trim();
}

export function modelscopeEnabled(): boolean {
  return Boolean(key()) && (process.env.MODELSCOPE_ENABLED ?? "1").trim() !== "0";
}

export function modelscopeModel(): string {
  return process.env.MODELSCOPE_EDIT_MODEL?.trim() || "Qwen/Qwen-Image-Edit-2509";
}

/** كيصيفط مهمة تعديل ⇒ task_id */
export async function submitModelscopeEdit(
  imageDataUrl: string,
  prompt: string,
): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
  const k = key();
  if (!k) return { ok: false, reason: "modelscope: not_configured" };
  try {
    const res = await fetch(`${BASE}/v1/images/generations`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${k}`,
        "content-type": "application/json",
        "X-ModelScope-Async-Mode": "true",
      },
      body: JSON.stringify({
        model: modelscopeModel(),
        prompt: prompt.slice(0, 1500),
        image_url: [imageDataUrl],
      }),
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, reason: `modelscope: HTTP ${res.status} ${text.slice(0, 160)}` };
    const j = JSON.parse(text) as { task_id?: string; taskId?: string };
    const id = j.task_id || j.taskId;
    if (!id) return { ok: false, reason: `modelscope: no task_id ${text.slice(0, 120)}` };
    return { ok: true, id };
  } catch (e) {
    return { ok: false, reason: `modelscope: ${e instanceof Error ? e.message : "network"}` };
  }
}

export type MsState = {
  state: "queued" | "done" | "failed";
  image?: string;
  detail?: string;
};

/** كيسقسي على المهمة — كيرجّع صورة كـ data URL إلا كملت */
export async function checkModelscopeTask(id: string): Promise<MsState> {
  const k = key();
  if (!k) return { state: "failed", detail: "not_configured" };
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) return { state: "failed", detail: "bad id" };
  try {
    const res = await fetch(`${BASE}/v1/tasks/${id}`, {
      headers: {
        authorization: `Bearer ${k}`,
        "X-ModelScope-Task-Type": "image_generation",
      },
    });
    const text = await res.text();
    if (!res.ok) return { state: "queued", detail: `tasks ${res.status} ${text.slice(0, 100)}` };
    const j = JSON.parse(text) as {
      task_status?: string;
      output_images?: string[];
    };
    const st = (j.task_status || "").toUpperCase();
    if (st === "FAILED") return { state: "failed", detail: "task failed" };
    if (st !== "SUCCEED") return { state: "queued", detail: st || "running" };
    const url = j.output_images?.[0];
    if (!url) return { state: "failed", detail: "no output" };
    try {
      const img = await fetch(url);
      if (!img.ok) return { state: "done", image: url };
      const b64 = Buffer.from(await img.arrayBuffer()).toString("base64");
      const ct = (img.headers.get("content-type") || "image/png").split(";")[0];
      return { state: "done", image: `data:${ct};base64,${b64}` };
    } catch {
      return { state: "done", image: url };
    }
  } catch (e) {
    return { state: "queued", detail: e instanceof Error ? e.message : "network" };
  }
}
