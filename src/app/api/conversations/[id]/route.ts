import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Ctx = { params: Promise<{ id: string }> };

async function owned(id: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "unauthorized" as const };
  if (!UUID_RE.test(id)) return { error: "not_found" as const };
  const [c] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.clientId, user.id)));
  if (!c) return { error: "not_found" as const };
  return { conversation: c };
}

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const found = await owned(id);
  if (found.error) {
    return NextResponse.json(
      { errorCode: found.error },
      { status: found.error === "unauthorized" ? 401 : 404 },
    );
  }
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));
  return NextResponse.json({ conversation: found.conversation, messages: rows });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const found = await owned(id);
  if (found.error) {
    return NextResponse.json(
      { errorCode: found.error },
      { status: found.error === "unauthorized" ? 401 : 404 },
    );
  }
  await db.delete(conversations).where(eq(conversations.id, id));
  return NextResponse.json({ ok: true });
}
