// OpenAI-compatible chat client.
// Without any configuration it uses the free Pollinations endpoint (no key needed, rate limited).
// To use your own provider set: AI_BASE_URL, AI_API_KEY, AI_MODEL
// e.g. AI_BASE_URL=https://api.openai.com/v1/chat/completions AI_MODEL=gpt-4o-mini

export type ChatMsg = { role: "system" | "user" | "assistant"; content: string };

export class AIError extends Error {
  constructor(
    message: string,
    public kind: "rate_limit" | "failed" = "failed",
  ) {
    super(message);
  }
}

const BASE_URL = process.env.AI_BASE_URL || "https://text.pollinations.ai/openai";
const API_KEY = process.env.AI_API_KEY || "";
const MODEL = process.env.AI_MODEL || "openai";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Opts = { temperature?: number; noRetry?: boolean };

async function doCall(messages: ChatMsg[], opts: Opts): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(BASE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(API_KEY ? { Authorization: `Bearer ${API_KEY}` } : {}),
        },
        body: JSON.stringify({
          model: MODEL,
          messages,
          temperature: opts.temperature ?? 0.7,
        }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch {
      throw new AIError("تعذر الاتصال بخدمة الذكاء الاصطناعي");
    }

    if (res.status === 402 || res.status === 429) {
      const text = await res.text().catch(() => "");
      const m = /(\d+)\s*s/.exec(text);
      const wait = m ? Number(m[1]) : 45;
      if (attempt === 0 && !opts.noRetry && wait <= 60) {
        await sleep((wait + 1) * 1000);
        continue;
      }
      throw new AIError("الخدمة المجانية مشغولة دابا، عاود حاول بعد شوية.", "rate_limit");
    }

    if (!res.ok) {
      throw new AIError(`خطأ من خدمة الذكاء الاصطناعي (${res.status})`);
    }

    const data = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: string | null } }[];
    } | null;
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) throw new AIError("جواب فارغ من الذكاء الاصطناعي، عاود حاول");
    return content;
  }
  throw new AIError("فشل الطلب");
}

// The free endpoint only allows one request at a time per IP, so we queue calls.
let chain: Promise<unknown> = Promise.resolve();

export function callAI(messages: ChatMsg[], opts: Opts = {}): Promise<string> {
  if (API_KEY) return doCall(messages, opts);
  const run = () => doCall(messages, opts);
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  return p;
}
