/**
 * cache-shared.ts — كاش مشترك بين كل نسخ السيرفر (Postgres).
 *
 * علاش: الكاش اللي كان فـ ai.ts كيعيش فـ ذاكرة نسخة وحدة (lambda). كل نسخة جديدة
 * كتحل بذاكرة خاوية ⇒ نفس السؤال كيتعاود و كيتخلّص من جديد.
 * هاد الملف كيخزّن الجواب فـ Postgres ⇒ أي نسخة كتلقاه.
 *
 * قواعد الأمان:
 *  - fail-open: إلا طاح الداتابيز ولا وقع بطء، الكاش كيتقفل و الخدمة كتكمل عادية.
 *  - circuit breaker: 3 أخطاء متتالية ⇒ الكاش يتقفل 5 دقايق (ما نضيّعوش latency فـ كل طلب).
 *  - كل استعلام عندو سقف زمني (1.2s) ⇒ ما كيوقّفش الجواب.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db";

const QUERY_TIMEOUT_MS = 1_200;
const MAX_CONTENT_CHARS = 20_000; // جواب أطول من هادا ما كيتخزّنش (بلا فايدة + كيقرش الداتابيز)
const FAIL_THRESHOLD = 3;
const BREAKER_MS = 5 * 60_000;

type Breaker = { fails: number; until: number };
const g = globalThis as unknown as { __novaCacheBreaker?: Breaker };
const breaker: Breaker = g.__novaCacheBreaker ?? { fails: 0, until: 0 };
g.__novaCacheBreaker = breaker;

let ensured = false;
let writes = 0;
const SWEEP_EVERY = 200; // كل 200 كتابة ⇒ تنظيف الجوابات المنتهية (بلا cron)

function open(): boolean {
  return Date.now() >= breaker.until;
}
function ok(): void {
  breaker.fails = 0;
}
function fail(): void {
  breaker.fails += 1;
  if (breaker.fails >= FAIL_THRESHOLD) {
    breaker.until = Date.now() + BREAKER_MS;
    breaker.fails = 0;
  }
}

/** سقف زمني: إلا ما جاوبش الداتابيز فـ الوقت، كنرجعو fallback و كنكملو. */
async function withTimeout<T>(work: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guard = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), QUERY_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, guard]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type Raw = { rows?: Array<Record<string, unknown>> };

async function query(q: ReturnType<typeof sql>): Promise<Array<Record<string, unknown>>> {
  const res = (await db.execute(q)) as unknown as Raw;
  return res.rows ?? [];
}

export async function ensureSharedCacheTable(): Promise<void> {
  if (ensured) return;
  await query(sql`
    CREATE TABLE IF NOT EXISTS nova_answer_cache (
      key text PRIMARY KEY,
      content text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      hits integer NOT NULL DEFAULT 0
    )
  `);
  await query(sql`CREATE INDEX IF NOT EXISTS nova_answer_cache_exp_idx ON nova_answer_cache (expires_at)`);
  ensured = true;
}

/** كيرجّع الجواب المخزّن ولا null. كيزيد عدّاد الإصابات بلا ما يستنى. */
export async function sharedCacheGet(key: string): Promise<string | null> {
  if (!process.env.DATABASE_URL || !open()) return null;
  try {
    await ensureSharedCacheTable();
    const rows = await withTimeout(
      query(sql`
        UPDATE nova_answer_cache
           SET hits = hits + 1
         WHERE key = ${key} AND expires_at > now()
        RETURNING content
      `),
      [] as Array<Record<string, unknown>>,
    );
    const content = rows[0]?.content;
    ok();
    return typeof content === "string" && content.length > 0 ? content : null;
  } catch {
    fail();
    return null;
  }
}

/** كيخزّن الجواب. fire-and-forget: ما كيوقّفش الجواب على المستعمل. */
export async function sharedCacheSet(key: string, content: string, ttlMs: number): Promise<void> {
  if (!process.env.DATABASE_URL || !open()) return;
  if (!content || content.length > MAX_CONTENT_CHARS) return;
  const seconds = Math.max(60, Math.round(ttlMs / 1000));
  try {
    await ensureSharedCacheTable();
    await withTimeout(
      query(sql`
        INSERT INTO nova_answer_cache (key, content, expires_at)
        VALUES (${key}, ${content}, now() + (${seconds}::int * interval '1 second'))
        ON CONFLICT (key) DO UPDATE
           SET content = EXCLUDED.content,
               expires_at = EXCLUDED.expires_at,
               created_at = now()
      `),
      [],
    );
    ok();
    writes += 1;
    if (writes % SWEEP_EVERY === 0) void sharedCacheSweep();
  } catch {
    fail();
  }
}

/** تنظيف الجوابات المنتهية — كيتنفّذ مرة فـ بعض المرات برك. */
export async function sharedCacheSweep(): Promise<void> {
  if (!process.env.DATABASE_URL || !open()) return;
  try {
    await query(sql`DELETE FROM nova_answer_cache WHERE expires_at < now() - interval '1 hour'`);
    ok();
  } catch {
    fail();
  }
}

export type SharedCacheStats = { entries: number; hits: number; available: boolean };

export async function sharedCacheStats(): Promise<SharedCacheStats> {
  if (!process.env.DATABASE_URL || !open()) return { entries: 0, hits: 0, available: false };
  try {
    await ensureSharedCacheTable();
    const rows = await withTimeout(
      query(sql`
        SELECT count(*) AS entries,
               coalesce(sum(hits), 0) AS hits
          FROM nova_answer_cache
         WHERE expires_at > now()
      `),
      [] as Array<Record<string, unknown>>,
    );
    const x = rows[0] ?? {};
    ok();
    return { entries: Number(x.entries ?? 0), hits: Number(x.hits ?? 0), available: true };
  } catch {
    fail();
    return { entries: 0, hits: 0, available: false };
  }
}
