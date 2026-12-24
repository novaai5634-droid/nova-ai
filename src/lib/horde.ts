/**
 * horde.ts — تعديل الصور عبر AI Horde (شبكة GPU ديال المتطوعين)
 * -----------------------------------------------------------------
 * • مجاني بلا حد — و لكن فـ الطابور.
 * • بلا مفتاح: apikey = "0000000000" (مجهول، kudos سالبين ⇒ أولوية ضعيفة).
 * • بمفتاح مسجّل (HORDE_API_KEY): الأولوية كتطلع بزاف، و الـ kudos كيتزادو
 *   إلا شغّلت worker ولا تبرعت.
 *
 * متغيرات اختيارية:
 *   HORDE_API_KEY      — مفتاح من stablehorde.net (مجاني)
 *   HORDE_MODELS       — لائحة مفصولة بفاصلة (افتراضي: SDXL/Realistic)
 *   HORDE_STEPS        — عدد الخطوات (افتراضي 26)
 *   HORDE_SIZE         — 768 ولا 1024 (افتراضي 768)
 *   HORDE_DENOISE      — قوة التغيير 0..1 (افتراضي 0.68)
 */

const BASE = "https://stablehorde.net/api/v2";
const CLIENT_AGENT = "nova-ai:1.0:github.com/novaai5634-droid/nova-ai";

function apiKey(): string {
  const k = (process.env.HORDE_API_KEY ?? "").trim();
  return k || "0000000000";
}

export function hordeRegistered(): boolean {
  return Boolean((process.env.HORDE_API_KEY ?? "").trim());
}

export function hordeEnabled(): boolean {
  return (process.env.HORDE_ENABLED ?? "1").trim() !== "0";
}

function models(): string[] {
  const raw = (process.env.HORDE_MODELS ?? "").trim();
  if (raw) return raw.split(",").map((s) => s.trim()).filter(Boolean);
  // موديلات SDXL متوفرة عند العمال، جودة أحسن من stable_diffusion
  return ["AlbedoBase XL (SDXL)", "Juggernaut XL", "Dreamshaper", "stable_diffusion"];
}

function size(): { width: number; height: number } {
  const s = Number.parseInt(process.env.HORDE_SIZE ?? "768", 10);
  const v = Number.isFinite(s) && s >= 512 && s <= 1024 ? Math.round(s / 64) * 64 : 768;
  return { width: v, height: v };
}

export type HordeSubmit = { ok: true; id: string; kudos?: number } | { ok: false; reason: string };

/** كيصيفط مهمة img2img ⇒ jobId */
export async function submitHordeEdit(imageB64: string, prompt: string): Promise<HordeSubmit> {
  const { width, height } = size();
  const steps = Math.min(50, Math.max(8, Number.parseInt(process.env.HORDE_STEPS ?? "26", 10) || 26));
  const denoise = Math.min(1, Math.max(0.2, Number.parseFloat(process.env.HORDE_DENOISE ?? "0.68") || 0.68));

  const body = {
    prompt,
    params: {
      width,
      height,
      steps,
      cfg_scale: 6.5,
      n: 1,
      sampler_name: "k_euler_a",
      denoising_strength: denoise,
    },
    nsfw: false,
    censor_nsfw: true,
    trusted_workers: false,
    source_image: imageB64,
    source_processing: "img2img",
    models: models(),
    r2: true, // كيرجع URL مؤقت بدل ما يعاود يرفع (أسرع)
  };

  try {
    const res = await fetch(`${BASE}/generate/async`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: apiKey(),
        "Client-Agent": CLIENT_AGENT,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, reason: `horde: HTTP ${res.status} ${text.slice(0, 180)}` };
    const j = JSON.parse(text) as { id?: string; kudos?: number };
    if (!j.id) return { ok: false, reason: `horde: no id ${text.slice(0, 120)}` };
    return { ok: true, id: j.id, kudos: j.kudos };
  } catch (e) {
    return { ok: false, reason: `horde: ${e instanceof Error ? e.message : "network"}` };
  }
}

export type HordeState = {
  state: "queued" | "done" | "failed";
  position?: number;
  processing?: number;
  etaSeconds?: number;
  image?: string;
  detail?: string;
};

export async function checkHordeEdit(id: string): Promise<HordeState> {
  if (!/^[0-9a-f-]{8,64}$/i.test(id)) return { state: "failed", detail: "bad id" };
  try {
    const chk = await fetch(`${BASE}/generate/check/${id}`, {
      headers: { "Client-Agent": CLIENT_AGENT, apikey: apiKey() },
    });
    if (!chk.ok) {
      const t = await chk.text();
      if (chk.status === 404) return { state: "failed", detail: "job not found" };
      return { state: "queued", detail: `check ${chk.status} ${t.slice(0, 100)}` };
    }
    const c = (await chk.json()) as {
      done?: boolean;
      faulted?: boolean;
      waiting?: number;
      processing?: number;
      queue_position?: number;
      is_possible?: boolean;
    };
    if (c.faulted) return { state: "failed", detail: "faulted" };
    if (!c.done) {
      const pos = c.queue_position ?? 0;
      return {
        state: "queued",
        position: pos,
        processing: c.processing ?? 0,
        // تقدير: ~0.6 ثانية لكل موضع + ~40 ثانية للرسم
        etaSeconds: Math.round(pos * 0.6) + (c.processing ? 10 : 45),
      };
    }
    const st = await fetch(`${BASE}/generate/status/${id}`, {
      headers: { "Client-Agent": CLIENT_AGENT, apikey: apiKey() },
    });
    if (!st.ok) return { state: "failed", detail: `status ${st.status}` };
    const s = (await st.json()) as { generations?: { img?: string }[]; faulted?: boolean };
    if (s.faulted) return { state: "failed", detail: "faulted" };
    const url = s.generations?.[0]?.img;
    if (!url) return { state: "failed", detail: "no image" };
    try {
      const imgRes = await fetch(url);
      if (!imgRes.ok) return { state: "done", image: url };
      const b64 = Buffer.from(await imgRes.arrayBuffer()).toString("base64");
      return { state: "done", image: `data:image/webp;base64,${b64}` };
    } catch {
      return { state: "done", image: url };
    }
  } catch (e) {
    return { state: "queued", detail: e instanceof Error ? e.message : "network" };
  }
}

/** كيلغي المهمة (باش ما تبقاش فـ الطابور) */
export async function cancelHordeEdit(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/generate/status/${id}`, {
      method: "DELETE",
      headers: { "Client-Agent": CLIENT_AGENT, apikey: apiKey() },
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** رصيد الـ kudos (كيبان للأدمن فـ /api/edit-image) */
export async function hordeUser(): Promise<{ username: string; kudos: number } | null> {
  try {
    const res = await fetch(`${BASE}/find_user`, {
      headers: { "Client-Agent": CLIENT_AGENT, apikey: apiKey() },
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { username?: string; kudos?: number };
    return { username: j.username ?? "", kudos: typeof j.kudos === "number" ? j.kudos : 0 };
  } catch {
    return null;
  }
}
