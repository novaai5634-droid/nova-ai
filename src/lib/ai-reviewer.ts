import type { ChatMsg } from "./ai";

type ReviewInput = {
  question: string;
  draft: string;
  language: string;
  evidence?: { title: string; url: string; snippet: string }[];
};

/** Optional second-pass review. This checks a draft; it does not train model weights. */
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
      body: JSON.stringify({ model, messages, temperature: 0.1, max_tokens: 1800 }),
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
