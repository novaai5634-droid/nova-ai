import type { ChatMsg } from "./ai";

type ReviewInput = {
  question: string;
  draft: string;
  language: string;
  evidence?: { title: string; url: string; snippet: string }[];
};

/** Optional second-pass review. This checks a draft; it does not train model weights. */
/**
 * nova54: «المراجعة الثانية» كانت كتخدم على كل سؤال (جواب كامل زايد = ~50% توكنات زايدة).
 * دابا كتخدم غير إلا كانت كتزيد قيمة حقيقية:
 *  - جواب مبني على مصادر ويب (خاص نتحققو من الأرقام و النسب) ✅
 *  - سؤال حسّاس: أرقام/مالي/طبي/قانوني/كود/حسابات ✅
 *  - إجابة طويلة فيها بزاف أرقام ✅
 * الباقي (سلام، رأي، كتابة، ترجمة، شرح بسيط) = ما كيتدقّقش.
 *
 * AI_REVIEWER_MODE=always ⇒ السلوك القديم (كل سؤال) · =off ⇒ ما كتدقّق والو.
 */
const SENSITIVE_RE =
  /(\d|٪|%|سعر|ثمن|دولار|يورو|درهم|دينار|ريال|صرف|تضخم|فائدة|ضريبة|راتب|ميزانية|ربح|خسارة|قرض|استثمار|بيتكوين|ذهب|جرعة|دواء|ملغ|مرض|أعراض|تشخيص|قانون|عقد|محكمة|غرامة|code|bug|error|function|javascript|python|sql|api|price|rate|tax|salary|budget|loan|invest|dose|mg|dosage|symptom|diagnos|legal|contract|calculate|compute)/i;

const TRIVIAL_RE =
  /^(سلام|السلام|صباح الخير|مساء الخير|مرحبا|أهلا|شكرا|شكراً|بارك الله|how are you|hello|hi|thanks|thank you|good morning|good evening)[\s!.,?؟]*$/i;

export function needsReview(input: {
  question: string;
  draft: string;
  hasSources?: boolean;
  service?: string;
}): boolean {
  const mode = (process.env.AI_REVIEWER_MODE ?? "smart").trim().toLowerCase();
  if (mode === "off" || mode === "never") return false;
  if (mode === "always") return true;

  const service = input.service ?? "chat";
  if (service === "image" || service === "deep" || service === "translate" || service === "doc") return false;
  if (!input.draft || input.draft.trim().length < 40) return false;
  if (TRIVIAL_RE.test(input.question.trim())) return false;
  if (input.hasSources) return true;
  if (SENSITIVE_RE.test(input.question)) return true;

  // جواب طويل فيه أرقام كثيرة = يستاهل تدقيق
  const digits = (input.draft.match(/\d/g) ?? []).length;
  return input.draft.length > 1200 && digits >= 12;
}

export async function reviewDraft(input: ReviewInput): Promise<string | null> {
  const apiKey = process.env.AI_REVIEWER_API_KEY?.trim();
  if (!apiKey || process.env.AI_REVIEWER_ENABLED === "false") return null;

  const rawBase = (process.env.AI_REVIEWER_BASE_URL || "https://api.groq.com/openai/v1").trim().replace(/\/+$/, "");
  const url = rawBase.endsWith("/chat/completions") ? rawBase : `${rawBase}/chat/completions`;
  const model = process.env.AI_REVIEWER_MODEL || "llama-3.3-70b-versatile";
  const evidence = (input.evidence ?? [])
    .slice(0, 6)
    .map((item, i) => `[${i + 1}] ${item.title}\n${item.url}\n${item.snippet}`)
    .join("\n\n")
    .slice(0, 8000);

  const system =
    `أنت مدقّق مستقل لمسودة إجابة. أخرج الإجابة النهائية فقط بلغة ${input.language} وبـ Markdown. ` +
    "قارن المسودة بالسؤال والأدلة المقدمة؛ صحح الأخطاء الواضحة واحذف الادعاءات غير المدعومة، ولا تخترع حقائق أو مصادر. " +
    "إذا لم تكف الأدلة فصرّح بعدم التأكد. لا تكشف خطوات التفكير. إذا كانت المسودة مناسبة فأعدها دون تغيير جوهري.";
  const user =
    "السؤال:\n" + input.question.slice(0, 8000) +
    "\n\nالأدلة المتاحة:\n" + (evidence || "لا توجد نتائج ويب مرفقة.") +
    "\n\nالمسودة المطلوب تدقيقها:\n" + input.draft.slice(0, 12000);
  const messages: ChatMsg[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
        // nova54: سقف متكيّف — التدقيق ما كيحتاجش 1800 توكن إلا إلا كانت المسودة طويلة
        max_tokens: Math.min(1800, Math.max(400, Math.ceil(input.draft.length / 3))),
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) return null;

    const data = (await response.json().catch(() => null)) as {
      choices?: { message?: { content?: string | null } }[];
    } | null;
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    // Reviewer downtime must never block the primary answer.
    return null;
  }
}
