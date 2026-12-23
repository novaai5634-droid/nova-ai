import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Attach legacy guest conversations from this browser to the signed-in account.
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });

  let body: { clientId?: string };
  try {
    body = (await req.json()) as { clientId?: string };
  } catch {
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }

  const clientId = body.clientId?.trim() ?? "";
  if (clientId.length < 8 || clientId.length > 100 || clientId === user.id) {
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }

  const claimed = await db
    .update(conversations)
    .set({ clientId: user.id })
    .where(eq(conversations.clientId, clientId))
    .returning({ id: conversations.id });

  return NextResponse.json({ ok: true, claimed: claimed.length });
}
