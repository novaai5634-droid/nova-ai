import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiLearnings } from "@/db/schema";

// Keep learned facts private to each account, both in memory and in Postgres.
const memoryCache = new Map<string, { query: string; fact: string; category?: string }[]>();
const lastCacheSync = new Map<string, number>();


/* ---------------- إعدادات الذاكرة (بلا جدول جديد) ---------------- */
const settingCache = new Map<string, { on: boolean; at: number }>();
// حقائق خايبة (بقايا ضمائر/كلمات) ما كنخدّموهاش فـ الـ prompt
const JUNK_FACT = /:\s*(ها|هي|هو|هم|هما|فيه|فيها|فينا|في|من|على|the|it|this|that|a|an|me|my)\s*$/i;
export function isUsefulFact(fact: string): boolean {
  const f = (fact || "").trim();
  return f.length >= 8 && !JUNK_FACT.test(f);
}
const MEMORY_OFF = "memory=off";

export async function isMemoryEnabled(userId: string): Promise<boolean> {
  const c = settingCache.get(userId);
  if (c && Date.now() - c.at < 60_000) return c.on;
  try {
    const rows = await db
      .select({ fact: aiLearnings.learnedFact })
      .from(aiLearnings)
      .where(eq(aiLearnings.userId, userId))
      .limit(200);
    const on = !rows.some((r) => r.fact === MEMORY_OFF);
    settingCache.set(userId, { on, at: Date.now() });
    return on;
  } catch {
    return true; // إلا طاح الاستعلام، ما نعطّلوش الذاكرة
  }
}

export async function setMemoryEnabled(userId: string, enabled: boolean): Promise<void> {
  try {
    if (enabled) {
      await db
        .delete(aiLearnings)
        .where(and(eq(aiLearnings.userId, userId), eq(aiLearnings.category, "setting")));
    } else {
      await db.insert(aiLearnings).values({
        userId,
        triggerQuery: "settings",
        learnedFact: MEMORY_OFF,
        category: "setting",
      });
    }
    settingCache.set(userId, { on: enabled, at: Date.now() });
    clearLearningCache(userId);
  } catch {
    /* fail-safe */
  }
}

export function clearLearningCache(userId: string): void {
  memoryCache.delete(userId);
  lastCacheSync.delete(userId);
}

/**
 * Heuristics to detect if the user's message is correcting a previous mistake or providing a fact.
 */
export function detectUserCorrection(message: string): string | null {
  const trimmed = message.trim();
  if (trimmed.length < 10 || trimmed.length > 800) return null;

  // Patterns for correction in Arabic / English / French
  const patterns = [
    /(?:لا[،,\s]+)?(?:الصحيح|الصح|الصواب|الحقيقة)\s*(?:هو|هي|أن|ان|:)\s*(.+)/i,
    /(?:أنت\s+)?(?:غالط|غلطان|مخطئ|خطأ|راكم غالطين)\s*[،,:\s]+\s*(.+)/i,
    /(?:تصحيح|ملاحظة|تعديل)\s*[:،,]\s*(.+)/i,
    /(?:no[,\s]+)?(?:actually|the correct (?:answer|fact) is|correction:?)\s*(.+)/i,
    /(?:non[,\s]+)?(?:en fait|c'est faux[،,\s]+|la bonne r[eé]ponse est)\s*(.+)/i,
  ];

  for (const pattern of patterns) {
    const match = pattern.exec(trimmed);
    if (match && match[1] && match[1].trim().length >= 8) {
      return match[1].trim();
    }
  }

  return null;
}

/**
 * Safely saves a learned insight or correction to the database.
 */
export async function saveLearnedFact(
  userId: string,
  triggerQuery: string,
  learnedFact: string,
  category = "general",
): Promise<void> {
  try {
    const cleanFact = learnedFact.replace(/\s+/g, " ").trim().slice(0, 500);
    const cleanTrigger = triggerQuery.replace(/\s+/g, " ").trim().slice(0, 300);

    if (!cleanFact) return;

    // Save to in-memory fast cache
    const userFacts = memoryCache.get(userId) ?? [];
    userFacts.unshift({ query: cleanTrigger, fact: cleanFact });
    memoryCache.set(userId, userFacts.slice(0, 50));

    // Persist to Postgres
    await db.insert(aiLearnings).values({
      userId,
      triggerQuery: cleanTrigger,
      learnedFact: cleanFact,
      category,
    });
  } catch {
    // Fail-safe: if table does not exist yet or DB is busy, don't break chat
  }
}

/**
 * Retrieves learned knowledge and corrections to augment Nova's prompt.
 */
export async function getLearningsContext(userId: string, query: string): Promise<string> {
  const now = Date.now();
  const lastSync = lastCacheSync.get(userId) ?? 0;

  // Sync cache every 60 seconds
  if (now - lastSync > 60_000) {
    try {
      const rows = await db
        .select({ query: aiLearnings.triggerQuery, fact: aiLearnings.learnedFact, category: aiLearnings.category })
        .from(aiLearnings)
        .where(eq(aiLearnings.userId, userId))
        .orderBy(desc(aiLearnings.createdAt))
        .limit(30);
      memoryCache.set(userId, rows.filter((r) => r.category !== "setting"));
      lastCacheSync.set(userId, now);
    } catch {
      // Table may not exist yet
      lastCacheSync.set(userId, now + 120_000);
    }
  }

  const userFacts = (memoryCache.get(userId) ?? []).filter(
    (f) => f.fact !== MEMORY_OFF && isUsefulFact(f.fact),
  );
  if (userFacts.length === 0) return "";

  // 1) الحقائق الثابتة (اسم، مدينة، مهنة، لغة) — دايماً، ماشي غير ملي تطابق السؤال
  const STABLE = new Set(["identity", "location", "work", "preference"]);
  // آخر قيمة لكل فئة (باش ما يبقاش «سطيف» و «ها» بجوج)
  const latestByCat = new Map<string, string>();
  for (const f of userFacts) {
    const c = String(f.category ?? "");
    if (!STABLE.has(c) || latestByCat.has(c)) continue;
    latestByCat.set(c, f.fact);
  }
  const stable = [...latestByCat.values()].slice(0, 4).map((fact) => ({ fact, query: "", category: "" }));

  // 2) التصحيحات/المعارف المرتبطة بالسؤال الحالي
  const queryLower = query.toLowerCase();
  const matched = userFacts.filter((f) => {
    if (STABLE.has(String(f.category ?? ""))) return false;
    const words = f.query.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    return words.some((w) => queryLower.includes(w));
  });

  const selected = [...stable, ...matched.slice(0, 2)];
  if (selected.length === 0) return "";

  const lines = selected.map((item) => `• ${item.fact}`).join("\n");
  return `[ذاكرة المستعمل — خدّمها بلا ما تعاود تسقسي:\n${lines}\nاستعمل الاسم/المدينة/المهنة كيما هوما. إذا سقساك المستعمل على راسو (شكون أنا / شنو سميتي / فينا نسكن / فينا كنتخدم) جاوب مباشرة من هاد المعطيات بلا ما تقول «ما نعرفش» ولا تسقسي عليه.\nما تقولش للمستعمل بلي عندك «ذاكرة» ولا «ملف»، غير استعملها بشكل طبيعي]`;
}
