import { NextResponse } from "next/server";
import { and, desc, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { saveLearnedFact } from "@/lib/learning";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });

  try {
    const body = (await req.json()) as {
      messageId?: string;
      rating?: "up" | "down" | null;
      correction?: string;
    };
    if (!body.messageId) return NextResponse.json({ ok: false }, { status: 400 });

    const [row] = await db
      .select({ id: messages.id, content: messages.content, conversationId: messages.conversationId, createdAt: messages.createdAt, meta: messages.meta })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(and(eq(messages.id, body.messageId), eq(messages.role, "assistant"), eq(conversations.clientId, user.id)))
      .limit(1);

    if (row) {
      const updatedMeta = { ...(row.meta || {}), rating: body.rating ?? null };
      await db.update(messages).set({ meta: updatedMeta }).where(eq(messages.id, row.id));

      const correction = body.correction?.replace(/\s+/g, " ").trim();
      if (correction && correction.length >= 8 && correction.length <= 1000) {
        const [question] = await db
          .select({ content: messages.content })
          .from(messages)
          .where(
            and(
              eq(messages.conversationId, row.conversationId),
              eq(messages.role, "user"),
              lt(messages.createdAt, row.createdAt),
            ),
          )
          .orderBy(desc(messages.createdAt))
          .limit(1);
        await saveLearnedFact(user.id, question?.content ?? row.content, correction, "user-feedback");
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
