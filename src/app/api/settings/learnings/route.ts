import { NextResponse } from "next/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { aiLearnings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { clearLearningCache, isMemoryEnabled, isUsefulFact, setMemoryEnabled } from "@/lib/learning";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });
  try {
    const rows = await db
      .select({ id: aiLearnings.id, fact: aiLearnings.learnedFact, category: aiLearnings.category, createdAt: aiLearnings.createdAt })
      .from(aiLearnings)
      .where(and(eq(aiLearnings.userId, user.id), ne(aiLearnings.category, "setting")))
      .orderBy(desc(aiLearnings.createdAt))
      .limit(50);
    const enabled = await isMemoryEnabled(user.id);
    return NextResponse.json({ learnings: rows.filter((r) => isUsefulFact(r.fact)), enabled });
  } catch {
    // The learning migration may not have been run yet.
    return NextResponse.json({ learnings: [], migrationRequired: true });
  }
}

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });
  try {
    await db
      .delete(aiLearnings)
      .where(and(eq(aiLearnings.userId, user.id), ne(aiLearnings.category, "setting")));
    clearLearningCache(user.id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ errorCode: "failed" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });
  let enabled = true;
  try {
    const body = (await req.json()) as { enabled?: boolean };
    enabled = body.enabled !== false;
  } catch {
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }
  await setMemoryEnabled(user.id, enabled);
  return NextResponse.json({ ok: true, enabled });
}
