import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiLearnings } from "@/db/schema";

// Keep learned facts private to each account, both in memory and in Postgres.
const memoryCache = new Map<string, { query: string; fact: string }[]>();
const lastCacheSync = new Map<string, number>();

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
        .select({ query: aiLearnings.triggerQuery, fact: aiLearnings.learnedFact })
        .from(aiLearnings)
        .where(eq(aiLearnings.userId, userId))
        .orderBy(desc(aiLearnings.createdAt))
        .limit(10);
      memoryCache.set(userId, rows);
      lastCacheSync.set(userId, now);
    } catch {
      // Table may not exist yet
      lastCacheSync.set(userId, now + 120_000);
    }
  }

  const userFacts = memoryCache.get(userId) ?? [];
  if (userFacts.length === 0) return "";

  // Find relevant or recent learnings
  const queryLower = query.toLowerCase();
  const matched = userFacts.filter((m) => {
    const words = m.query.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    return words.some((w) => queryLower.includes(w));
  });

  const selected = matched.length > 0 ? matched.slice(0, 3) : userFacts.slice(0, 2);
  if (selected.length === 0) return "";

  const lines = selected.map((item) => `• ${item.fact}`).join("\n");
  return `[معارف وتصحيحات تم تعلّمها تلقائياً من المحادثات السابقة]:\n${lines}`;
}
