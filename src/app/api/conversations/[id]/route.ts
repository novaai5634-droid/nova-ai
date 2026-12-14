import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages } from "@/db/schema";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Ctx = { params: Promise<{ id: string }> };

async function owned(req: Request, id: string) {
  const clientId = req.headers.get("x-client-id") ?? "";
  if (!UUID_RE.test(id) || clientId.length < 8) return null;
  const [c] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.clientId, clientId)));
  return c ?? null;
}

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const c = await owned(req, id);
  if (!c) return NextResponse.json({ error: "غير موجودة" }, { status: 404 });
  const rows = await db.select().from(messages).where(eq(messages.conversationId, id)).orderBy(asc(messages.createdAt));
  return NextResponse.json({ conversation: c, messages: rows });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  const c = await owned(req, id);
  if (!c) return NextResponse.json({ error: "غير موجودة" }, { status: 404 });
  await db.delete(conversations).where(eq(conversations.id, id));
  return NextResponse.json({ ok: true });
}
