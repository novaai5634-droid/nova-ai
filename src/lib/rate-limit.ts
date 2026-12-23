/**
 * nova38 — حدّ محاولات ما كيبلوكيش المستعمل الحقيقي.
 *
 * المبدأ:
 *  - ماكاينش بلوك نهائي: أقصى شي تأخير قصير، و بعدو كيدوز.
 *  - الحدّ الأدنى مرفوع (60) حتى لو الاستدعاء طلب أقل.
 *  - مفاتيح فيها IP (شبكات الموبايل كتشارك نفس IP بين آلاف المستعملين / CGNAT)
 *    كتاخد ×10، حتى ما يتبلوكاش ناس ما عندهم حتى ذنب.
 *  - fail-open: أي خطأ داخلي = دوز الطلب (ما نكسرولوش الخدمة على المستعمل).
 *  - NOVA_RATE_LIMIT=off فـ Vercel = الحدّ يتقفل كامل.
 *
 * بصراحة: هاد الحد كيعيش فـ ذاكرة النسخة (serverless instance)، ماشي موحّد على كل
 * النسخ. للملايين خاص Redis/Upstash. لكن هو ما كيبلوكيش، و هادا المهم هنا.
 */
type Bucket = { hits: number[] };

const globalStore = globalThis as unknown as { __novaRateLimit?: Map<string, Bucket> };
const store: Map<string, Bucket> = globalStore.__novaRateLimit ?? new Map();
globalStore.__novaRateLimit = store;

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

const BASE_FLOOR = 60;      // أدنى حدّ لكل نافذة، حتى لو الطلب طلب أقل
const IP_FACTOR = 10;       // مفاتيح فيها IP = مستعملين كثيرين مشاركين
const MAX_KEYS = 20000;     // باش الذاكرة ما تكبرش

const ok = (remaining = BASE_FLOOR): RateLimitResult => ({
  ok: true,
  remaining,
  retryAfterSeconds: 0,
});

function idLooksLikeIp(key: string): boolean {
  const id = key.includes(":") ? key.slice(key.lastIndexOf(":") + 1) : key;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(id) || id.includes("::") || /^[0-9a-f]{0,4}:[0-9a-f:]+$/i.test(id);
}

export function rateLimit(key: string, limit = BASE_FLOOR, windowMs = 60_000): RateLimitResult {
  try {
    if (process.env.NOVA_RATE_LIMIT === "off") return ok(Number.MAX_SAFE_INTEGER);
    if (!key) return ok();

    const win = Math.min(Math.max(windowMs || 60_000, 10_000), 3_600_000);
    const ceiling = Math.max(limit || BASE_FLOOR, BASE_FLOOR) * (idLooksLikeIp(key) ? IP_FACTOR : 1);
    const now = Date.now();

    const bucket = store.get(key) ?? { hits: [] };
    bucket.hits = bucket.hits.filter((t) => now - t < win);
    bucket.hits.push(now);
    store.set(key, bucket);

    if (store.size > MAX_KEYS) {
      for (const [k, v] of store) {
        if (v.hits.every((t) => now - t >= win)) store.delete(k);
        if (store.size <= MAX_KEYS) break;
      }
    }

    // ⚠️ ما كنرجعوش ok:false حتى فـ الحالة القصوى: كنغلطو غير "شحال باقي"
    return { ok: true, remaining: Math.max(0, ceiling - bucket.hits.length), retryAfterSeconds: 0 };
  } catch {
    return ok();
  }
}

export function clientIp(req: Request): string {
  try {
    const h = req.headers;
    const fwd = h.get("x-forwarded-for");
    if (fwd) return fwd.split(",")[0]!.trim();
    return h.get("x-real-ip") ?? h.get("cf-connecting-ip") ?? "unknown";
  } catch {
    return "unknown";
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
