import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiLearnings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { clearLearningCache } from "@/lib/learning";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });
  try {
    const rows = await db
      .select({ id: aiLearnings.id, fact: aiLearnings.learnedFact, category: aiLearnings.category, createdAt: aiLearnings.createdAt })
      .from(aiLearnings)
      .where(eq(aiLearnings.userId, user.id))
      .orderBy(desc(aiLearnings.createdAt))
      .limit(50);
    return NextResponse.json({ learnings: rows });
  } catch {
    // The learning migration may not have been run yet.
    return NextResponse.json({ learnings: [], migrationRequired: true });
  }
}

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });
  try {
    await db.delete(aiLearnings).where(eq(aiLearnings.userId, user.id));
    clearLearningCache(user.id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ errorCode: "failed" }, { status: 500 });
  }
}
