import { createHash } from "node:crypto";
import { sharedCacheGet, sharedCacheSet } from "./cache-shared";
import { countProviderCall, estimateMessagesTokens, estimateTokens, recordUsage } from "./usage";

export type ChatMsg = { role: "system" | "user" | "assistant"; content: string };

export type AIErrorCode = "rate_limit" | "failed" | "timeout" | "empty" | "config";

export class AIError extends Error {
  constructor(
    message: string,
    public code: AIErrorCode = "failed",
    public provider?: string,
  ) {
    super(message);
    this.name = "AIError";
  }
}

export type Opts = {
  temperature?: number;
  noRetry?: boolean;
  skipCache?: boolean;
  /** nova54: السقف ديال جواب هاد الطلب (متكيّف إلا ما تعطاش) */
  maxTokens?: number;
  /** nova54: نوع الخدمة (chat/search/code/deep/doc…) — كيوجّه اختيار السقف */
  service?: string;
  /** nova54: المستعمل — باش نعدّو التوكنات و السقف اليومي */
  userId?: string;
  /** nova54: مدة صلاحية الكاش (افتراضي 30 دقيقة) */
  cacheTtlMs?: number;
  /** nova54: بلوكي الكاش المشترك (Postgres) — للمستندات الطويلة و الصور */
  noSharedCache?: boolean;
};

type ProviderCandidate = {
  id: string;
  name: string;
  url: string;
  key: string;
  model: string;
  headers?: Record<string, string>;
  supportsTemperature?: boolean;
  type?: "openai" | "anthropic";
  free?: boolean;
};

const DEBUG = process.env.AI_DEBUG === "1" || process.env.NODE_ENV !== "production";
const REQUEST_TIMEOUT_MS = 14_000; // سقف لكل مزوّد (كان 90 ثانية → كان كيخلي السؤال يستنى)
const TOTAL_BUDGET_MS = 20_000; // سقف عام لكل السلسلة
const COOLDOWN_DURATION_MS = 30_000; // 30s cooldown on 429/503/529 (كان 60s → كان كيطوّل البلاصة على الكل)
const TIMEOUT_COOLDOWN_MS = 120_000; // مزوّد ضرب deadline → 2 min بعيد
const SLOW_LATENCY_MS = 13_000; // أبطأ من هادا = كيتحبس 5 دقايق
const SLOW_COOLDOWN_MS = 5 * 60_000;

// nova54: كاش أطول (30 دقيقة) — الجوابات العامة ما كتبدّلش كل 20 دقيقة
const CACHE_TTL_MS = Math.max(5, Number(process.env.AI_CACHE_TTL_MIN) || 30) * 60 * 1000;
// nova54: جولة وحدة فـ الـcascade (كانو جوجتين + سطوب 6s). AI_CASCADE_ROUNDS=2 كيرجّع السلوك القديم.
const CASCADE_ROUNDS = Math.min(Math.max(Number(process.env.AI_CASCADE_ROUNDS) || 1, 1), 2);
// nova54: سقف التوكنات — نظّامة حقيقية: قصير/عادي/طويل/حد أقصى
const MAX_TOKENS_HARD_CAP = Math.max(256, Number(process.env.AI_MAX_TOKENS_CAP) || 4096);

/**
 * nova54: سقف جواب متكيّف بدل 4096 ثابت للجميع.
 * علاش: الجواب القصير ما كيحتاجش 4096 — كل توكن زايد كيتخلّص و كيطوّل الردّ.
 * الأمثلة: «سلام» = 800 · سؤال عادي = 1600 · كود/مستند = 4096 · «بالتفصيل» = 4096.
 */
function resolveMaxTokens(messages: ChatMsg[], opts: Opts): number {
  if (opts.maxTokens && opts.maxTokens > 0) return Math.min(opts.maxTokens, MAX_TOKENS_HARD_CAP);
  const service = opts.service ?? "chat";
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const q = lastUser.length;
  const wantsLong = /(بالتفصيل|مفصل|مفصّل|بالتفصيل الممل|خطوة بخطوة|بالخطوات|اشرح لي بالتفصيل|مقال|تقرير|بحث كامل|شرح طويل|detailed|in depth|step by step|essay|long answer|thoroughly|explain fully|write an article)/i.test(lastUser);
  const wantsShort = /(باختصار|بإيجاز|في جملة|قصير|سريع|بلا شرح|concise|briefly|short answer|in one line|tldr)/i.test(lastUser);

  if (wantsShort) return Math.min(700, MAX_TOKENS_HARD_CAP);
  if (service === "code" || service === "deep" || service === "doc") return MAX_TOKENS_HARD_CAP;
  if (wantsLong) return MAX_TOKENS_HARD_CAP;
  if (service === "translate") return Math.min(2200, MAX_TOKENS_HARD_CAP);
  if (q <= 90) return Math.min(900, MAX_TOKENS_HARD_CAP);
  if (q <= 320) return Math.min(1600, MAX_TOKENS_HARD_CAP);
  return Math.min(2400, MAX_TOKENS_HARD_CAP);
}

/**
 * nova54: توكنات حقيقية من المزوّد.
 * كنخزّنوها فـ WeakMap على مصفوفة الرسائل نفسها (كل طلب عندو مصفوفة خاصة)
 * ⇒ بلا ما نبدّلو توقيع الدوال و بلا ما تختلط الحسابات بين الطلبات.
 */
type AiUsage = { input: number; output: number };
const usageByCall = new WeakMap<ChatMsg[], AiUsage>();

function noteUsage(messages: ChatMsg[], usage: AiUsage | null): void {
  if (usage && (usage.input > 0 || usage.output > 0)) usageByCall.set(messages, usage);
}

// In-memory circuit breaker cooldowns: candidateId -> timestamp when cooldown ends
const cooldownMap = new Map<string, number>();
// Providers that answered but were very slow → temporarily demoted (kept, not deleted)
const slowMap = new Map<string, number>();

// nova39: cooldown متكيّف — أول 429 كياخد 5 ثواني برك (NVIDIA كيرجع فـ 1.5s)
// و كل مرة كتعاود كيطول: 5s → 15s → 45s → 90s
const failStreak = new Map<string, number>();
function penalize(candidateId: string): void {
  const n = (failStreak.get(candidateId) ?? 0) + 1;
  failStreak.set(candidateId, n);
  const base = 5_000 * Math.pow(3, Math.min(n - 1, 3));
  setCooldown(candidateId, Math.min(base, 90_000));
}
function reward(candidateId: string): void {
  failStreak.delete(candidateId);
}

const HEDGE_AFTER_MS = 4_500; // إلا ما جاوبش المزوّد فـ 6 ثواني → نبعثو لثاني بموازاة

// In-memory response cache for instant 0-token answers (TTL: 20 mins, max 600 items)
type CacheEntry = { content: string; expiresAt: number };
const answerCache = new Map<string, CacheEntry>();

function getCacheKey(messages: ChatMsg[]): string {
  const serialized = messages.map((m) => `${m.role}:${m.content.trim()}`).join("|");
  return createHash("sha256").update(serialized).digest("hex");
}

function getFromCache(key: string): string | null {
  const entry = answerCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    answerCache.delete(key);
    return null;
  }
  return entry.content;
}

function saveToCache(key: string, content: string, ttlMs = CACHE_TTL_MS): void {
  if (answerCache.size > 600) {
    const oldest = answerCache.keys().next().value;
    if (oldest) answerCache.delete(oldest);
  }
  answerCache.set(key, { content, expiresAt: Date.now() + ttlMs });
}

/** nova54: الكاش المشترك كيخزّن جوابات كبيرة — حدّدنا السقف باش ما نقرشوش الداتابيز. */
function cacheablePromptSize(messages: ChatMsg[]): boolean {
  // نص طويل (مستند/PDF/ملف) = تقريباً مستحيل يتعاود ⇒ ما نخزّنوهش
  const total = messages.reduce((n, m) => n + m.content.length, 0);
  return total > 0 && total <= 16_000;
}

function parseKeys(val: string | undefined): string[] {
  if (!val) return [];
  return val
    .split(/[\n,]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

/** nova39: موديلات متعددة لكل مزوّد من متغيّر واحد (مفصولة بفاصلة) */
function modelsFromEnv(envName: string, fallback: string[]): string[] {
  const raw = process.env[envName];
  const list = raw ? raw.split(/[\n,]+/).map((m) => m.trim()).filter(Boolean) : fallback;
  const uniq = Array.from(new Set(list.filter(Boolean)));
  return uniq.length ? uniq : fallback.filter(Boolean);
}

function formatChatUrl(raw: string): string {
  const base = raw.trim().replace(/\/+$/, "");
  return base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
}

/**
 * Dynamically builds the multi-provider candidate pool from environment variables.
 * Priority cascade order:
 *  0. Anthropic Claude (Flagship precision if ANTHROPIC_API_KEY / CLAUDE_API_KEY provided)
 *  1. Groq Cloud (High-speed LPU - 70B & 8B)
 *  2. OpenRouter (Free Tier Frontier Models: DeepSeek-R1, Llama-3.3-70B, Qwen-2.5-72B)
 *  3. NVIDIA NIM Cloud (z-ai/glm-5.3-flash، و Nemotron-3-Ultra اختياري)
 *  4. SambaNova Cloud (gpt-oss-120b)
 *  5. Mistral AI (mistral-small-latest)
 *  6. Generic Slots 1 to 15 (AI_SLOT_1_URL, AI_SLOT_1_KEY, AI_SLOT_1_MODEL...)
 *  7. Standard legacy custom slot (AI_BASE_URL, AI_API_KEY, AI_MODEL)
 */
function getProviderCandidates(): ProviderCandidate[] {
  const list: ProviderCandidate[] = [];

  // 0. Anthropic Claude (Flagship reasoning & intelligence)
  const claudeKeys = [
    ...parseKeys(process.env.ANTHROPIC_API_KEY),
    ...parseKeys(process.env.CLAUDE_API_KEY),
  ];
  claudeKeys.forEach((key, i) => {
    list.push({
      id: `claude_${i + 1}`,
      name: `Anthropic Claude 3.5 (Key #${i + 1})`,
      url: "https://api.anthropic.com/v1/messages",
      key,
      model: process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest",
      supportsTemperature: true,
      type: "anthropic",
    });
  });

  // 0.5 مجاني بلا مفتاح: بوابة مفتوحة (بدون API key) — موديلات :free
  //     KILO_URL / KILO_MODELS / KILO_KEY اختيارية للتجاوز
  const kiloUrl = (process.env.KILO_URL || "https://api.kilo.ai/api/gateway").trim().replace(/\/+$/, "");
  const kiloKey = (process.env.KILO_KEY || "").trim();
  // الترتيب مبني على قياس حقيقي (training/reports/provider-eval.json):
  //   auto-free = 85% / 7.5s · solar-mini = 75% / 2.4s (أسرع) · intellect = 429 متكرر · flint = بطيء جداً (تحيّد)
  const kiloModels = modelsFromEnv("KILO_MODELS", [
    "kilo-auto/free",
    "upstage/solar-mini-4-5-free",
    "prime-intellect/intellect-4:free",
  ]);
  // ⚠️ مقيس: تفعيلها بالافتراضي **كيضرّ** (الجودة 85%→80%، الزمن 2.5s→7.8s)
  //    ⇒ مطفيّة بالافتراضي. شغّلها غير إلا خلصت الحصص: KILO_ENABLED=1
  const kiloMax = Math.max(1, Math.min(4, Number(process.env.KILO_MAX_MODELS ?? "1")));
  if ((process.env.KILO_ENABLED ?? "0").trim() === "1") {
    kiloModels.slice(0, kiloMax).forEach((model, mi) => {
      list.push({
        id: `kilo_${mi + 1}`,
        name: `Free Gateway ${model}`,
        url: `${kiloUrl}/chat/completions`,
        key: kiloKey, // فارغ = بلا Authorization (البوابة كتبقبل بلا مفتاح)
        model,
        supportsTemperature: true,
        free: true,
      });
    });
  }

  // 0.6 مزوّدين مجانيين اختياريين: كيتفعّلو غير إلا كان المفتاح موجود (بلا ما نطلبو من المستخدم)
  const freeOptional: { env: string; id: string; name: string; url: string; models: string[] }[] = [
    // موديلات مجانية مؤكّدة (200k توكن/يوم): vaaya/free · gpt-oss-120b:free · gemma-4-26b:free · deepseek-v4.1-flash:free
    {
      env: "VAAYA_API_KEY",
      id: "vaaya",
      name: "Free Tier A",
      url: "https://vaaya.ai/api/llm/v1",
      models: modelsFromEnv("VAAYA_MODELS", [
        process.env.VAAYA_MODEL || "vaaya/free",
        "openai/gpt-oss-120b:free",
      ]),
    },
    { env: "CHUTES_API_KEY", id: "chutes", name: "Free Tier B", url: "https://llm.chutes.ai/v1", models: modelsFromEnv("CHUTES_MODELS", [process.env.CHUTES_MODEL || "deepseek-ai/DeepSeek-V3"]) },
  ];
  for (const fp of freeOptional) {
    const keys = parseKeys(process.env[fp.env]);
    keys.forEach((key, i) => {
      fp.models.forEach((model, mi) => {
        list.push({
          id: `${fp.id}_${mi + 1}_${i + 1}`,
          name: `${fp.name} (${model})`,
          url: `${fp.url}/chat/completions`,
          key,
          model,
          supportsTemperature: true,
          free: true,
        });
      });
    });
  }

  // 1. Groq Cloud (High-speed LPU)
  const groqKeys = [...parseKeys(process.env.GROQ_API_KEY), ...parseKeys(process.env.GROQ_API_KEYS)];
  const groqModels = modelsFromEnv("GROQ_MODELS", [
    process.env.GROQ_MODEL || "openai/gpt-oss-120b",
    process.env.GROQ_MODEL_2 || "openai/gpt-oss-20b",
  ]);
  groqKeys.forEach((key, i) => {
    groqModels.forEach((model, mi) => {
      list.push({
        id: `groq_${mi + 1}_${i + 1}`,
        name: `Groq ${model} (Key #${i + 1})`,
        url: "https://api.groq.com/openai/v1/chat/completions",
        key,
        model,
        supportsTemperature: true,
      });
    });
  });

  // 2. OpenRouter Free Models Tier (DeepSeek-R1, Llama 70B, Qwen 72B)
  const openRouterKeys = [
    ...parseKeys(process.env.OPENROUTER_API_KEY),
    ...parseKeys(process.env.OPENROUTER_API_KEYS),
  ];
  const openRouterModels = modelsFromEnv("OPENROUTER_MODELS", [
    process.env.OPENROUTER_MODEL || "z-ai/glm-5.3:free",
    process.env.OPENROUTER_MODEL_2 || "nvidia/nemotron-3-ultra-550b-a55b:free",
    process.env.OPENROUTER_MODEL_3 || "google/gemma-4-31b-it:free",
  ]);
  openRouterKeys.forEach((key, i) => {
    openRouterModels.forEach((model, mi) => {
      list.push({
        id: `openrouter_${mi + 1}_${i + 1}`,
        name: `OpenRouter ${model} (Key #${i + 1})`,
        url: "https://openrouter.ai/api/v1/chat/completions",
        key,
        model,
        headers: {
          "HTTP-Referer": "https://nova-ai.vercel.app",
          "X-Title": "Nova AI Studio",
        },
        supportsTemperature: true,
      });
    });
  });

  // 3. NVIDIA NIM Cloud (Enterprise H100s)
  const nvidiaKeys = [...parseKeys(process.env.NVIDIA_API_KEY), ...parseKeys(process.env.NVIDIA_API_KEYS)];
  const nvidiaModels = modelsFromEnv("NVIDIA_MODELS", [
    process.env.NVIDIA_MODEL || "z-ai/glm-5.3-flash",
    ...(process.env.NVIDIA_SECOND === "1"
      ? [process.env.NVIDIA_MODEL_2 || "nvidia/nemotron-3-ultra-550b-a55b"]
      : []),
  ]);
  nvidiaKeys.forEach((key, i) => {
    nvidiaModels.forEach((model, mi) => {
      list.push({
        id: `nvidia_${mi + 1}_${i + 1}`,
        name: `NVIDIA NIM ${model} (Key #${i + 1})`,
        url: "https://integrate.api.nvidia.com/v1/chat/completions",
        key,
        model,
        supportsTemperature: true,
      });
    });
  });

  // 3.5 LLM7.io — بلا مفتاح ("unused") ولا توكن مجاني من token.llm7.io
  //     التوكن المجاني: 60 RPM · 250 طلب/ساعة · 100k توكن/يوم
  {
    const llm7Key = (process.env.LLM7_API_KEY || "unused").trim() || "unused";
    const llm7Models = modelsFromEnv("LLM7_MODELS", [
      "gpt-oss:20b",
      "gemma4:31b",
      "mistral-Nemo-Instruct-2407",
    ]);
    llm7Models.forEach((model, mi) => {
      list.push({
        id: `llm7_${mi + 1}`,
        name: `LLM7 ${model}`,
        url: "https://api.llm7.io/v1/chat/completions",
        key: llm7Key,
        model,
        supportsTemperature: true,
      });
    });
  }

  // 4. SambaNova Cloud
  const sambanovaKeys = [
    ...parseKeys(process.env.SAMBANOVA_API_KEY),
    ...parseKeys(process.env.SAMBANOVA_API_KEYS),
  ];
  const sambaModels = modelsFromEnv("SAMBANOVA_MODELS", [
    process.env.SAMBANOVA_MODEL || "gpt-oss-120b",
  ]);
  sambanovaKeys.forEach((key, i) => {
    sambaModels.forEach((model, mi) => {
      list.push({
        id: `sambanova_${mi + 1}_${i + 1}`,
        name: `SambaNova ${model} (Key #${i + 1})`,
        url: "https://api.sambanova.ai/v1/chat/completions",
        key,
        model,
        supportsTemperature: true,
      });
    });
  });

  // 5. Mistral AI La Plateforme
  const mistralKeys = [...parseKeys(process.env.MISTRAL_API_KEY), ...parseKeys(process.env.MISTRAL_API_KEYS)];
  mistralKeys.forEach((key, i) => {
    list.push({
      id: `mistral_${i + 1}`,
      name: `Mistral AI (Key #${i + 1})`,
      url: "https://api.mistral.ai/v1/chat/completions",
      key,
      model: process.env.MISTRAL_MODEL || "mistral-small-latest",
      supportsTemperature: true,
    });
  });

  // 6. Cohere (Command R+ via OpenAI Compatibility API)
  const cohereKeys = [...parseKeys(process.env.COHERE_API_KEY), ...parseKeys(process.env.COHERE_API_KEYS)];
  const cohereModels = modelsFromEnv("COHERE_MODELS", [
    process.env.COHERE_MODEL || "command-a-plus-05-2026",
  ]);
  cohereKeys.forEach((key, i) => {
    cohereModels.forEach((model, mi) => {
      list.push({
        id: `cohere_${mi + 1}_${i + 1}`,
        name: `Cohere ${model} (Key #${i + 1})`,
        url: "https://api.cohere.com/compatibility/v1/chat/completions",
        key,
        model,
        supportsTemperature: true,
      });
    });
  });

  // 6. Generic Custom Slots 1 through 15 (AI_SLOT_1_URL, AI_SLOT_1_KEY, AI_SLOT_1_MODEL...)
  for (let slot = 1; slot <= 15; slot++) {
    const slotUrl = process.env[`AI_SLOT_${slot}_URL`];
    const slotKey = process.env[`AI_SLOT_${slot}_KEY`];
    const slotModel = process.env[`AI_SLOT_${slot}_MODEL`];
    if (slotUrl && slotKey) {
      list.push({
        id: `custom_slot_${slot}`,
        name: `Custom Slot #${slot} (${slotModel || "default"})`,
        url: formatChatUrl(slotUrl),
        key: slotKey,
        model: slotModel || "default",
        supportsTemperature: true,
      });
    }
  }

  // 6.4 AI_FREE_FIRST=1 ⇒ المجاني بلا مفتاح كيتجرّب قبل الكل (بلا ما نحيدو الاحتياط)
  if ((process.env.AI_FREE_FIRST ?? "").trim() === "1") {
    list.sort((a, b) => Number(Boolean(b.free)) - Number(Boolean(a.free)));
  }

  // 6.5 ترتيب المزوّدين: PROVIDER_PRIORITY=nvidia,groq,... (اختياري)
  const priorityRaw = (process.env.PROVIDER_PRIORITY || "").trim();
  if (priorityRaw) {
    const order = priorityRaw.split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    const fam = (id: string) => id.split("_")[0].toLowerCase();
    list.sort((a, b) => {
      const ia = order.indexOf(fam(a.id));
      const ib = order.indexOf(fam(b.id));
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }

  // 7. Legacy/Default Custom Provider (AI_BASE_URL, AI_API_KEY, AI_MODEL)
  if (process.env.AI_BASE_URL && process.env.AI_API_KEY) {
    list.unshift({
      id: "primary_custom",
      name: "Primary Custom Provider",
      url: formatChatUrl(process.env.AI_BASE_URL),
      key: process.env.AI_API_KEY,
      model: process.env.AI_MODEL || "default",
      supportsTemperature: true,
    });
  }

  return list;
}

function isCoolingDown(candidateId: string): boolean {
  const until = cooldownMap.get(candidateId);
  if (!until) return false;
  if (Date.now() > until) {
    cooldownMap.delete(candidateId);
    return false;
  }
  return true;
}

function setCooldown(candidateId: string, durationMs = COOLDOWN_DURATION_MS): void {
  cooldownMap.set(candidateId, Date.now() + durationMs);
}

function isSlow(candidateId: string): boolean {
  const until = slowMap.get(candidateId);
  if (!until) return false;
  if (Date.now() > until) {
    slowMap.delete(candidateId);
    return false;
  }
  return true;
}

function markSlow(candidateId: string, ms: number): void {
  if (ms >= SLOW_LATENCY_MS) slowMap.set(candidateId, Date.now() + SLOW_COOLDOWN_MS);
  else slowMap.delete(candidateId);
}

async function callSingleCandidate(
  candidate: ProviderCandidate,
  messages: ChatMsg[],
  opts: Opts,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<string> {
  const budget = Math.max(2_500, Math.min(timeoutMs, REQUEST_TIMEOUT_MS));
  // -------------------------------------------------------------
  // Anthropic Claude native protocol (/v1/messages)
  // -------------------------------------------------------------
  if (candidate.type === "anthropic") {
    const systemPrompt = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");

    const anthropicMessages = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

    const payload: Record<string, unknown> = {
      model: candidate.model,
      max_tokens: resolveMaxTokens(messages, opts),
      messages: anthropicMessages,
    };
    if (systemPrompt) payload.system = systemPrompt;
    if (candidate.supportsTemperature && opts.temperature !== undefined) {
      payload.temperature = opts.temperature;
    }

    countProviderCall();
    const res = await fetch(candidate.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": candidate.key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(budget),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      const errorMsg = `[${candidate.name}] HTTP ${res.status}: ${detail.slice(0, 180)}`;
      if (DEBUG) console.error(errorMsg);

      // 429 = Rate limit, 529 = Overloaded, 402/400 credit issue, 5xx = Server error
      if (
        res.status === 429 ||
        res.status === 529 ||
        res.status === 402 ||
        res.status >= 500 ||
        (res.status === 400 && detail.includes("credit_balance"))
      ) {
        penalize(candidate.id);
        throw new AIError(errorMsg, "rate_limit", candidate.name);
      }

      if (res.status === 401 || res.status === 403) {
        setCooldown(candidate.id, 10 * 60 * 1000);
        throw new AIError(errorMsg, "config", candidate.name);
      }

      throw new AIError(errorMsg, "failed", candidate.name);
    }

    const data = (await res.json().catch(() => null)) as {
      content?: { type: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    } | null;
    if (data?.usage) {
      noteUsage(messages, {
        input: Number(data.usage.input_tokens ?? 0),
        output: Number(data.usage.output_tokens ?? 0),
      });
    }

    const content = data?.content?.find((c) => c.type === "text")?.text?.trim();
    if (!content) {
      throw new AIError(`[${candidate.name}] returned empty content`, "empty", candidate.name);
    }

    return content;
  }

  // -------------------------------------------------------------
  // OpenAI-compatible protocol (/v1/chat/completions)
  // -------------------------------------------------------------
  const payload: Record<string, unknown> = {
    model: candidate.model,
    messages,
    max_tokens: resolveMaxTokens(messages, opts),
  };
  if (candidate.supportsTemperature && opts.temperature !== undefined) {
    payload.temperature = opts.temperature;
  }

  countProviderCall();
  const res = await fetch(candidate.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(candidate.key ? { Authorization: `Bearer ${candidate.key}` } : {}),
      ...(candidate.headers || {}),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(budget),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    const errorMsg = `[${candidate.name}] HTTP ${res.status}: ${detail.slice(0, 180)}`;
    if (DEBUG) console.error(errorMsg);

    // Rate limits (429), Payment / Quota exceeded (402), Server Overload (503/502/504)
    if (res.status === 429 || res.status === 402 || res.status >= 500) {
      penalize(candidate.id);
      throw new AIError(errorMsg, "rate_limit", candidate.name);
    }

    if (res.status === 401 || res.status === 403) {
      // Invalid key - cool down for 10 minutes to avoid spamming
      setCooldown(candidate.id, 10 * 60 * 1000);
      throw new AIError(errorMsg, "config", candidate.name);
    }

    throw new AIError(errorMsg, "failed", candidate.name);
  }

  const data = (await res.json().catch(() => null)) as {
    choices?: { message?: { content?: string | null } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  } | null;

  if (data?.usage) {
    const input = Number(data.usage.prompt_tokens ?? 0);
    const output = Number(data.usage.completion_tokens ?? 0);
    if (input > 0 || output > 0) noteUsage(messages, { input, output });
  }

  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new AIError(`[${candidate.name}] returned empty content`, "empty", candidate.name);
  }

  return content;
}

/**
 * Public zero-config fallback (Pollinations GET endpoint).
 * Always available as the safety net when all custom keys hit their limits.
 */
async function callPublicFallback(messages: ChatMsg[]): Promise<string> {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join(" ");
  const conversation = messages.filter((m) => m.role !== "system");
  const last = conversation[conversation.length - 1]?.content ?? "";
  const history = conversation
    .slice(0, -1)
    .slice(-3)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 300)}`)
    .join(" ");

  const promptText = [system, history, `User: ${last}`].join(" ").replace(/\s+/g, " ").trim();
  const truncated = promptText.length > 3200 ? promptText.slice(0, 3200) : promptText;
  const url = `https://text.pollinations.ai/${encodeURIComponent(truncated)}?model=openai`;

  if (DEBUG) console.log("[ai] Falling back to Public Zero-Config Safety Net");

  // 0) OpenAI-compatible POST (موديل openai-fast) — أسرع و أنضف من GET
  try {
    const pres = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer none" },
      body: JSON.stringify({
        model: "openai-fast",
        messages: [{ role: "system", content: system || "You are Nova AI." }, ...conversation.slice(-4)],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (pres.ok) {
      const pdata = (await pres.json().catch(() => null)) as {
        choices?: { message?: { content?: string | null } }[];
      } | null;
      const ptext = pdata?.choices?.[0]?.message?.content?.trim();
      if (ptext) return ptext;
    }
  } catch {
    /* كمل على GET */
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: { Accept: "text/plain" },
        signal: AbortSignal.timeout(15_000),
      });

      if (res.ok) {
        const text = (await res.text()).trim();
        if (text) return text;
      }

      if (res.status === 429 || res.status === 402 || res.status === 503) {
        if (attempt < 1) {
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
      }
    } catch {
      if (attempt < 1) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
    }
  }

  throw new AIError(
    "جميع أنظمة الذكاء الاصطناعي مشغولة حالياً بالكامل. يرجى المحاولة بعد دقيقة.",
    "rate_limit",
    "PublicFallback",
  );
}

/**
 * Main Multi-Provider Routing Function:
 * 1. Checks Cache for instant response.
 * 2. Iterates through all available providers (skipping cooled down ones).
 * 3. Automatically fails over to the next provider on any error.
 * 4. Falls back to the public safety net if all custom providers are exhausted.
 */
/** كي يطول المزوّد أكثر من stallMs، كنطلقو ثاني بموازاة و ناخدو لي يسبق */
async function raceWithStall(
  primary: Promise<string>,
  secondary: () => Promise<string>,
  stallMs: number,
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hedge = new Promise<string>((resolve, reject) => {
    timer = setTimeout(() => {
      secondary().then(resolve).catch(reject);
    }, stallMs);
  });
  try {
    return await Promise.race([primary, hedge]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** جولة وحدة على كل المزوّدين المتاحين — كترجع النص ولا null */
async function runCascade(
  messages: ChatMsg[],
  opts: Opts,
  deadline: number,
  forceRetry: Set<string>,
): Promise<{ content: string | null; rateLimited: string[] }> {
  const candidates = getProviderCandidates();
  const rateLimited: string[] = [];
  const usable = candidates.filter((c) => {
    if (isCoolingDown(c.id) && !forceRetry.has(c.id)) {
      if (DEBUG) console.log(`[ai] Skipping ${c.name} (on temporary cooldown)`);
      return false;
    }
    if (isSlow(c.id)) {
      if (DEBUG) console.log(`[ai] Skipping ${c.name} (slow)`);
      return false;
    }
    return true;
  });

  for (let idx = 0; idx < usable.length; idx++) {
    const candidate = usable[idx]!;
    const remaining = deadline - Date.now();
    if (remaining < 2_500) {
      if (DEBUG) console.warn("[ai] budget exhausted — stopping this round");
      break;
    }

    const startedAt = Date.now();
    try {
      if (DEBUG) console.log(`[ai] Routing request to: ${candidate.name}...`);
      const primary = callSingleCandidate(candidate, messages, opts, remaining);
      const hedgeCand = usable[idx + 1];
      const result =
        hedgeCand && remaining > HEDGE_AFTER_MS + 5_000
          ? await raceWithStall(
              primary,
              () => callSingleCandidate(hedgeCand, messages, opts, remaining - HEDGE_AFTER_MS),
              HEDGE_AFTER_MS,
            )
          : await primary;
      markSlow(candidate.id, Date.now() - startedAt);
      reward(candidate.id);
      return { content: result, rateLimited };
    } catch (err) {
      const aiErr = err as AIError;
      const elapsed = Date.now() - startedAt;
      const isTimeout = (err as { name?: string } | null)?.name === "TimeoutError" || elapsed >= remaining - 500;
      if (isTimeout) setCooldown(candidate.id, TIMEOUT_COOLDOWN_MS);
      if (aiErr.code === "rate_limit") rateLimited.push(candidate.id);
      if (DEBUG) {
        console.warn(`[ai] ${candidate.name} failed (${aiErr.code || "timeout"}, ${elapsed}ms). Cascading...`);
      }
    }
  }
  return { content: null, rateLimited };
}

/**
 * بثّ تدريجي (SSE): كيجرّب نفس ترتيب المزوّدين و كيبعت النص كيما كيوصل.
 * إذا حتى مزوّد ما عرفش يبثّ، كيرجع للطريقة العادية و كيبعت الجواب كامل مرّة وحدة.
 */
export async function callAIStream(
  messages: ChatMsg[],
  opts: Opts,
  onDelta: (delta: string) => void,
): Promise<string> {
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const candidates = getProviderCandidates().filter((c) => c.type !== "anthropic");

  for (const candidate of candidates) {
    if (Date.now() > deadline) break;
    if (isCoolingDown(candidate.id)) continue;
    const budget = Math.min(REQUEST_TIMEOUT_MS, Math.max(5_000, deadline - Date.now()));
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), budget);
    try {
      const payload: Record<string, unknown> = {
        model: candidate.model,
        messages,
        stream: true,
        max_tokens: resolveMaxTokens(messages, opts),
      };
      if (candidate.supportsTemperature && opts.temperature !== undefined) {
        payload.temperature = opts.temperature;
      }

      countProviderCall();
      const res = await fetch(candidate.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${candidate.key}`,
          ...(candidate.headers || {}),
        },
        body: JSON.stringify(payload),
        signal: ac.signal,
      });

      if (!res.ok || !res.body) {
        if (res.status === 429 || res.status === 402 || res.status >= 500) penalize(candidate.id);
        else if (res.status === 401 || res.status === 403) setCooldown(candidate.id, 10 * 60 * 1000);
        if (DEBUG) console.warn(`[ai:stream] ${candidate.name} HTTP ${res.status} → cascade`);
        continue;
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let full = "";
      let started = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith("data:")) continue;
          const body = t.slice(5).trim();
          if (!body || body === "[DONE]") continue;
          try {
            const j = JSON.parse(body) as { choices?: { delta?: { content?: string } }[] };
            const d = j.choices?.[0]?.delta?.content;
            if (d) {
              started = true;
              full += d;
              onDelta(d);
            }
          } catch {
            /* سطر مقطوع — نتجاهلوه */
          }
        }
      }

      if (started && full.trim()) {
        reward(candidate.id);
        return full.trim();
      }
      if (DEBUG) console.warn(`[ai:stream] ${candidate.name} didn't stream → cascade`);
    } catch {
      /* جرّب المزوّد اللي مورا */
    } finally {
      clearTimeout(timer);
    }
  }

  // ما لقيناش مزوّد كيبثّ → الجواب كامل مرّة وحدة (المستعمل ما كيبقاش فارغ)
  const whole = await callAI(messages, { ...opts, skipCache: true });
  onDelta(whole);
  return whole;
}

export async function callAI(messages: ChatMsg[], opts: Opts = {}): Promise<string> {
  const scope = opts.userId ?? "anon";
  const ttl = opts.cacheTtlMs && opts.cacheTtlMs > 0 ? opts.cacheTtlMs : CACHE_TTL_MS;

  // 1. كاش الذاكرة (L1) — فوري، 0 توكن
  const cacheKey = getCacheKey(messages);
  if (!opts.skipCache) {
    const cached = getFromCache(cacheKey);
    if (cached) {
      if (DEBUG) console.log("[ai] L1 cache hit (0 tokens)");
      void recordUsage({ scope, cacheHit: true, tokensIn: 0, tokensOut: 0 });
      return cached;
    }
  }

  // 2. الكاش المشترك Postgres (L2) — كيخدم حتى إلا كانت النسخة جديدة (lambda آخر)
  if (!opts.skipCache && !opts.noSharedCache && cacheablePromptSize(messages)) {
    const shared = await sharedCacheGet(cacheKey);
    if (shared) {
      if (DEBUG) console.log("[ai] L2 shared cache hit (0 tokens)");
      saveToCache(cacheKey, shared, ttl);
      void recordUsage({ scope, cacheHit: true, tokensIn: 0, tokensOut: 0 });
      return shared;
    }
  }

  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const promptTokens = estimateMessagesTokens(messages);

  const finish = (content: string): string => {
    saveToCache(cacheKey, content, ttl);
    if (!opts.noSharedCache && cacheablePromptSize(messages)) {
      void sharedCacheSet(cacheKey, content, ttl).catch(() => undefined);
    }
    const real = usageByCall.get(messages);
    void recordUsage({
      scope,
      tokensIn: real?.input ?? promptTokens,
      tokensOut: real?.output ?? estimateTokens(content),
    });
    return content;
  };

  // 3. جولة وحدة فـ الـcascade (nova54). الجولة الثانية كانت كتضيّع 6 ثواني + حصة كاملة
  //    على كل 429. AI_CASCADE_ROUNDS=2 كيرجّع السلوك القديم إلا احتجناه.
  let forceRetry = new Set<string>();
  for (let round = 0; round < CASCADE_ROUNDS; round++) {
    const roundDeadline = round === 0 ? Math.min(deadline, Date.now() + 12_000) : deadline;
    const { content, rateLimited } = await runCascade(messages, opts, roundDeadline, forceRetry);
    if (content) return finish(content);
    if (round < CASCADE_ROUNDS - 1) {
      const left = deadline - Date.now();
      if (left < 10_000) break;
      if (DEBUG) console.warn(`[ai] كل المزوّدين طاحو (${rateLimited.length} rate-limit) — إعادة محاولة بعد 6s`);
      await new Promise((r) => setTimeout(r, 6_000));
      forceRetry = new Set(rateLimited);
    }
  }

  // 4. إنقاذ: عاود جرّب 3 مزوّدين لي برّد أقرب — بدل ما نرجعو «مشغول» على المستعمل
  const rescue = getProviderCandidates()
    .map((c) => ({ c, until: cooldownMap.get(c.id) ?? 0 }))
    .sort((a, b) => a.until - b.until)
    .slice(0, 3);
  for (const { c } of rescue) {
    if (Date.now() > deadline + 8_000) break;
    try {
      if (DEBUG) console.log(`[ai] Last-resort retry: ${c.name}`);
      const r = await callSingleCandidate(c, messages, opts, REQUEST_TIMEOUT_MS);
      reward(c.id);
      return finish(r);
    } catch {
      /* كمل للّي مورا */
    }
  }

  // 5. آخر حلّ: نقطة عمومية مجانية
  const fallbackResult = await callPublicFallback(messages);
  return finish(fallbackResult);
}

/**
 * Helper to view active providers count and health status.
 */
export function getSystemPoolStats(): {
  totalConfigured: number;
  freeConfigured: number;
  available: number;
  coolingDown: number;
  cachedAnswers: number;
  providers: { name: string; ready: boolean; retryIn?: number }[];
} {
  const candidates = getProviderCandidates();
  const now = Date.now();
  const providers = candidates.map((c) => ({
    name: c.name,
    ready: !isCoolingDown(c.id) && !isSlow(c.id),
    retryIn: Math.max(0, Math.ceil(((cooldownMap.get(c.id) ?? now) - now) / 1000)),
  }));

  return {
    totalConfigured: candidates.length,
    freeConfigured: candidates.filter((c) => c.free).length,
    available: providers.filter((p) => p.ready).length,
    coolingDown: providers.filter((p) => !p.ready).length,
    cachedAnswers: answerCache.size,
    providers,
  };
}
