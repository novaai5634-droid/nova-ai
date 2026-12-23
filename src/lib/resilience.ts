/**
 * resilience.ts — مقاومة الازدحام.
 *
 * الفكرة: بدل ما نرمو للمستخدم «الخدمة مزدحمة» من أول 429،
 * نستنّاو، نعاودو، ونعملو طابور باش ما نحرقوش كل الحصص فـ نفس الثانية.
 */

/* ---------- 1. طابور بسيط (concurrency limiter) ---------- */
let active = 0;
const waiting: Array<() => void> = [];
const MAX_CONCURRENT = 3; // 3 طلبات فـ نفس الوقت لكل نسخة سيرفر

export async function withSlot<T>(fn: () => Promise<T>, max = MAX_CONCURRENT): Promise<T> {
  if (active >= max) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  active++;
  try {
    return await fn();
  } finally {
    active--;
    const next = waiting.shift();
    if (next) next();
  }
}

/* ---------- 2. إعادة محاولة مع احترام Retry-After ---------- */
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type RetryOptions = {
  tries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  onRetry?: (attempt: number, delayMs: number, status: number) => void;
};

function retryAfterMs(res: Response): number | null {
  const h = res.headers.get("retry-after");
  if (!h) return null;
  const secs = Number(h);
  if (!Number.isNaN(secs)) return secs * 1000;
  const date = Date.parse(h);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

export async function fetchResilient(
  input: RequestInfo | URL,
  init: RequestInit,
  opts: RetryOptions = {},
): Promise<Response> {
  const tries = opts.tries ?? 3;
  const base = opts.baseDelayMs ?? 800;
  const maxDelay = opts.maxDelayMs ?? 6000;

  let last: Response | null = null;

  for (let attempt = 1; attempt <= tries; attempt++) {
    const res = await fetch(input, init);
    last = res;

    const retryable = res.status === 429 || res.status === 503 || res.status === 502 || res.status >= 500;
    if (!retryable || attempt === tries) return res;

    const hinted = retryAfterMs(res);
    const backoff = Math.min(maxDelay, base * 2 ** (attempt - 1));
    const jitter = Math.random() * 300;
    const delay = hinted !== null ? Math.min(maxDelay, hinted) : backoff + jitter;

    opts.onRetry?.(attempt, delay, res.status);
    await sleep(delay);
  }

  return last as Response;
}

/* ---------- 3. تحويل الخطأ لرسالة إنسانية ---------- */
export type FailKind = "busy" | "limit" | "timeout" | "generic";

const MESSAGES: Record<string, Record<FailKind, string>> = {
  ar: {
    busy: "الخدمة مزدحمة شوية هاد اللحظة. عاود صيفط بعد 10 ثواني — رسالتك ما ضاعتش.",
    limit: "وصلت للحدّ ديالك. استنى شوية وكمّل.",
    timeout: "الجواب طوّل أكثر من اللازم. جرّب سؤال أقصر ولا عاود.",
    generic: "وقع مشكل مؤقت. عاود المحاولة.",
  },
  en: {
    busy: "The service is a bit busy. Send again in about 10 seconds — your message is safe.",
    limit: "You've reached your limit. Please wait a moment.",
    timeout: "The answer took too long. Try a shorter question or retry.",
    generic: "Something went wrong. Please retry.",
  },
  fr: {
    busy: "Le service est un peu chargé. Réessayez dans 10 secondes — votre message est conservé.",
    limit: "Vous avez atteint votre limite. Patientez un instant.",
    timeout: "La réponse a pris trop de temps. Essayez une question plus courte.",
    generic: "Une erreur temporaire est survenue.",
  },
};

export function failureMessage(kind: FailKind, locale = "ar"): string {
  return (MESSAGES[locale] ?? MESSAGES.ar)[kind];
}

export function classifyStatus(status: number): FailKind {
  if (status === 429) return "busy";
  if (status === 408 || status === 504) return "timeout";
  if (status >= 500) return "busy";
  return "generic";
}
