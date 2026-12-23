import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aiLearnings, conversations, users } from "@/db/schema";
import { destroySession, getCurrentUser } from "@/lib/auth";
import { clearLearningCache } from "@/lib/learning";

export const dynamic = "force-dynamic";

/**
 * حذف الحساب وكل البيانات المرتبطة به.
 *
 * - transaction: إما كلشي كيمسح ولا والو (قبل: إذا فشل حذف واحد، الحساب يبقى نصف محذوف).
 * - ai_learnings عندو ON DELETE CASCADE دابا (005_fixes.sql)، نحذفوه هنا صراحة
 *   احتياطاً للقواعد القديمة.
 * - محادثات الزائر: client_id نصي، كتمسح يدوياً.
 */
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });

  try {
    await db.transaction(async (tx) => {
      await tx.delete(conversations).where(eq(conversations.clientId, user.id));
      await tx.delete(aiLearnings).where(eq(aiLearnings.userId, user.id));
      await tx.delete(users).where(eq(users.id, user.id));
    });
  } catch {
    return NextResponse.json({ errorCode: "failed" }, { status: 500 });
  }

  clearLearningCache(user.id);
  await destroySession().catch(() => null);
  return NextResponse.json({ ok: true });
}
