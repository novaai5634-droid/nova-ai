/**
 * usage.ts — عدّاد التوكنات + سقف يومي لكل مستعمل.
 *
 * علاش: الـAPI كيتخلّص بالتوكنات. بلا عدّاد ما كتعرفش فين كيمشي الحصاد،
 * و بلا سقف مستعمل واحد كيقدر يحرق حصة النهار كاملة على الجميع.
 *
 * التصميم:
 *  - العدّاد فـ الذاكرة (سريع، بلا داتابيز) + فـ Postgres (مشترك بين النسخ).
 *  - إلا طاح الداتابيز: العدّاد كيبقى فـ الذاكرة و كلشي كيخدم (fail-open).
 *  - السقف كيتقفل بـ NOVA_DAILY_CAP=off (احتياط إلا حبسنا شي مستعمل حقيقي).
 */
import { sql } from "drizzle-orm";
import { db } from "@/db";

const QUERY_TIMEOUT_MS = 1_200;

export type TokenUsage = { input: number; output: number };

/** تقدير تقريبي (بلا مكتبة): لاتيني ≈ 3.8 حرف/توكن · عربي/غير لاتيني ≈ 2.2 حرف/توكن. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const limit = Math.min(text.length, 60_000);
  let ascii = 0;
  let other = 0;
  for (let i = 0; i < limit; i++) {
    if (text.charCodeAt(i) < 128) ascii++;
    else other++;
  }
  const scaled = limit < text.length ? text.length / limit : 1;
  return Math.ceil((ascii / 3.8 + other / 2.2) * scaled);
}

export function estimateMessagesTokens(messages: { content: string }[]): number {
  let total = 0;
  for (const m of messages) total += estimateTokens(m.content) + 4; // +4 = overhead الدور
  return total;
}

// ---------------- عدّادات الذاكرة (لكل نسخة) ----------------
export type Counters = {
  day: string;
  requests: number;
  answered: number;
  cacheHits: number;
  tokensIn: number;
  tokensOut: number;
  providerCalls: number;
  reviewed: number;
  reviewSkipped: number;
  truncated: number; // طلبات وقفو فـ السقف اليومي
};

const today = (): string => new Date().toISOString().slice(0, 10);

const g = globalThis as unknown as { __novaUsage?: Counters };
function counters(): Counters {
  const d = today();
  if (!g.__novaUsage || g.__novaUsage.day !== d) {
    g.__novaUsage = {
      day: d,
      requests: 0,
      answered: 0,
      cacheHits: 0,
      tokensIn: 0,
      tokensOut: 0,
      providerCalls: 0,
      reviewed: 0,
      reviewSkipped: 0,
      truncated: 0,
    };
  }
  return g.__novaUsage;
}

export function getUsageCounters(): Counters {
  return { ...counters() };
}

/** كيتزاد من داخل ai.ts — بلا داتابيز، فوري. */
export function countProviderCall(): void {
  counters().providerCalls += 1;
}
export function countReview(ran: boolean): void {
  const c = counters();
  if (ran) c.reviewed += 1;
  else c.reviewSkipped += 1;
}
export function countTruncated(): void {
  counters().truncated += 1;
}

let ensured = false;

type Raw = { rows?: Array<Record<string, unknown>> };

async function query(q: ReturnType<typeof sql>): Promise<Array<Record<string, unknown>>> {
  const res = (await db.execute(q)) as unknown as Raw;
  return res.rows ?? [];
}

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

export async function ensureUsageTable(): Promise<void> {
  if (ensured) return;
  await query(sql`
    CREATE TABLE IF NOT EXISTS nova_usage_daily (
      day date NOT NULL,
      scope text NOT NULL,
      requests integer NOT NULL DEFAULT 0,
      answered integer NOT NULL DEFAULT 0,
      cache_hits integer NOT NULL DEFAULT 0,
      tokens_in bigint NOT NULL DEFAULT 0,
      tokens_out bigint NOT NULL DEFAULT 0,
      PRIMARY KEY (day, scope)
    )
  `);
  ensured = true;
}

/**
 * كيسجّل استعمال واحد: فـ الذاكرة دايماً، و فـ الداتابيز إلا كانت خدامة.
 * ما كيرميش خطأ أبداً — log فقط.
 */
export async function recordUsage(input: {
  scope: string;
  tokensIn?: number;
  tokensOut?: number;
  cacheHit?: boolean;
  answered?: boolean;
}): Promise<void> {
  const c = counters();
  c.requests += 1;
  if (input.answered !== false) c.answered += 1;
  if (input.cacheHit) c.cacheHits += 1;
  c.tokensIn += Math.max(0, Math.round(input.tokensIn ?? 0));
  c.tokensOut += Math.max(0, Math.round(input.tokensOut ?? 0));

  if (!process.env.DATABASE_URL || !input.scope) return;
  const tIn = Math.max(0, Math.round(input.tokensIn ?? 0));
  const tOut = Math.max(0, Math.round(input.tokensOut ?? 0));
  try {
    await ensureUsageTable();
    await withTimeout(
      query(sql`
        INSERT INTO nova_usage_daily (day, scope, requests, answered, cache_hits, tokens_in, tokens_out)
        VALUES (current_date, ${input.scope}, 1, ${input.answered === false ? 0 : 1},
                ${input.cacheHit ? 1 : 0}, ${tIn}, ${tOut})
        ON CONFLICT (day, scope) DO UPDATE
           SET requests   = nova_usage_daily.requests + 1,
               answered   = nova_usage_daily.answered + EXCLUDED.answered,
               cache_hits = nova_usage_daily.cache_hits + EXCLUDED.cache_hits,
               tokens_in  = nova_usage_daily.tokens_in + EXCLUDED.tokens_in,
               tokens_out = nova_usage_daily.tokens_out + EXCLUDED.tokens_out
      `),
      [],
    );
  } catch {
    /* الداتابيز طاحت؟ الذاكرة كافية، ما نكسرولوش الخدمة */
  }
}

// ---------------- السقف اليومي ----------------
export type CapState = {
  ok: boolean;
  reason?: "requests" | "tokens";
  requests: number;
  limitRequests: number;
  tokens: number;
  limitTokens: number;
};

function limitRequests(): number {
  const n = Number(process.env.NOVA_DAILY_REQUESTS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 600;
}
function limitTokens(): number {
  const n = Number(process.env.NOVA_DAILY_TOKENS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1_500_000;
}

/** كيرجّع حالة السقف ديال اليوم لهاد المستعمل (بلا ما يبلوكي إلا إلا فات السقف). */
export async function checkDailyCap(scope: string): Promise<CapState> {
  const lr = limitRequests();
  const lt = limitTokens();
  const c = counters(); // ذاكرة النسخة الحالية
  let requests = c.requests;
  let tokens = c.tokensIn + c.tokensOut;

  if (process.env.DATABASE_URL && process.env.NOVA_DAILY_CAP !== "off" && scope) {
    try {
      await ensureUsageTable();
      const rows = await withTimeout(
        query(sql`
          SELECT requests, tokens_in + tokens_out AS tokens
            FROM nova_usage_daily
           WHERE day = current_date AND scope = ${scope}
        `),
        [] as Array<Record<string, unknown>>,
      );
      const x = rows[0];
      if (x) {
        // ناخدو الأكبر: الداتابيز (كل النسخ) ولا الذاكرة — ما نغلطوش فـ صالح المستعمل
        requests = Math.max(requests, Number(x.requests ?? 0));
        tokens = Math.max(tokens, Number(x.tokens ?? 0));
      }
    } catch {
      /* fail-open: نكملو بعدّاد الذاكرة */
    }
  }

  if (process.env.NOVA_DAILY_CAP === "off") {
    return { ok: true, requests, limitRequests: lr, tokens, limitTokens: lt };
  }
  if (requests >= lr) return { ok: false, reason: "requests", requests, limitRequests: lr, tokens, limitTokens: lt };
  if (tokens >= lt) return { ok: false, reason: "tokens", requests, limitRequests: lr, tokens, limitTokens: lt };
  return { ok: true, requests, limitRequests: lr, tokens, limitTokens: lt };
}

// ---------------- قراءة الإحصائيات (/stats) ----------------
export type UsageDay = {
  day: string;
  requests: number;
  answered: number;
  cacheHits: number;
  tokensIn: number;
  tokensOut: number;
  tokens: number;
};

export type UsageSummary = {
  available: boolean;
  days: UsageDay[];
  total: Omit<UsageDay, "day">;
  counters: Counters;
};

const zero = (): Omit<UsageDay, "day"> => ({
  requests: 0,
  answered: 0,
  cacheHits: 0,
  tokensIn: 0,
  tokensOut: 0,
  tokens: 0,
});

export async function getUsageStats(days = 30): Promise<UsageSummary> {
  const countersNow = getUsageCounters();
  if (!process.env.DATABASE_URL) {
    return { available: false, days: [], total: zero(), counters: countersNow };
  }
  try {
    await ensureUsageTable();
    const span = Math.min(Math.max(days, 1), 365);
    const rows = await withTimeout(
      query(sql`
        SELECT to_char(day, 'YYYY-MM-DD') AS day,
               coalesce(sum(requests), 0)   AS requests,
               coalesce(sum(answered), 0)   AS answered,
               coalesce(sum(cache_hits), 0) AS cache_hits,
               coalesce(sum(tokens_in), 0)  AS tokens_in,
               coalesce(sum(tokens_out), 0) AS tokens_out
          FROM nova_usage_daily
         WHERE day >= current_date - ${span - 1}::int
         GROUP BY day
         ORDER BY day DESC
      `),
      [] as Array<Record<string, unknown>>,
    );
    const list: UsageDay[] = rows.map((x) => ({
      day: String(x.day),
      requests: Number(x.requests ?? 0),
      answered: Number(x.answered ?? 0),
      cacheHits: Number(x.cache_hits ?? 0),
      tokensIn: Number(x.tokens_in ?? 0),
      tokensOut: Number(x.tokens_out ?? 0),
      tokens: Number(x.tokens_in ?? 0) + Number(x.tokens_out ?? 0),
    }));
    const total = list.reduce((acc, d) => {
      acc.requests += d.requests;
      acc.answered += d.answered;
      acc.cacheHits += d.cacheHits;
      acc.tokensIn += d.tokensIn;
      acc.tokensOut += d.tokensOut;
      acc.tokens += d.tokens;
      return acc;
    }, zero());
    return { available: true, days: list, total, counters: countersNow };
  } catch {
    return { available: false, days: [], total: zero(), counters: countersNow };
  }
}
