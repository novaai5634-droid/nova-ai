import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const clientId = req.headers.get("x-client-id") ?? "";
  if (clientId.length < 8 || clientId.length > 100) return NextResponse.json({ conversations: [] });
  const rows = await db
    .select({
      id: conversations.id,
      service: conversations.service,
      title: conversations.title,
      updatedAt: conversations.updatedAt,
    })
    .from(conversations)
    .where(eq(conversations.clientId, clientId))
    .orderBy(desc(conversations.updatedAt))
    .limit(50);
  return NextResponse.json({ conversations: rows });
}
