import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages, type MessageMeta } from "@/db/schema";
import { AIError, callAI, type ChatMsg } from "@/lib/ai";
import { webSearch } from "@/lib/search";
import { IMAGE_SYSTEM, SIZES, STYLES, buildSystem } from "@/lib/prompts";
import { SERVICE_MAP } from "@/lib/services";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Body = {
  conversationId?: string | null;
  service?: string;
  message?: string;
  options?: Record<string, string>;
};

async function generate(
  service: string,
  text: string,
  options: Record<string, string>,
  history: ChatMsg[],
): Promise<{ content: string; meta: MessageMeta | null }> {
  // ---------- Image generation ----------
  if (service === "image") {
    let enPrompt = text;
    if (/[^\x00-\x7F]/.test(text)) {
      try {
        enPrompt = await callAI(
          [
            { role: "system", content: IMAGE_SYSTEM },
            { role: "user", content: text },
          ],
          { noRetry: true, temperature: 0.8 },
        );
      } catch {
        enPrompt = text;
      }
    }
    const style = STYLES[options.style ?? ""] ?? "";
    const size = SIZES[options.size ?? ""] ?? SIZES.square;
    const finalPrompt = [enPrompt.replace(/\s+/g, " ").slice(0, 600), style].filter(Boolean).join(", ");
    const seed = Math.floor(Math.random() * 1_000_000);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(finalPrompt)}?width=${size.w}&height=${size.h}&seed=${seed}&nologo=true&model=flux`;
    return {
      content: "هادي الصورة ديالك 🎨 — إلا ما عجباتكش، عاود صيفط نفس الوصف باش تخرج ليك وحدة جديدة.",
      meta: { image: { url, prompt: finalPrompt } },
    };
  }

  const system = buildSystem(service, options);
  if (!system) throw new AIError("خدمة غير معروفة");

  // ---------- Web search ----------
  if (service === "search") {
    const results = await webSearch(text, 6);
    const ctx = results.length
      ? results.map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet}`).join("\n\n")
      : "(ما لقيت حتى نتيجة من الويب)";
    const msgs: ChatMsg[] = [
      { role: "system", content: system },
      ...history.slice(0, -1).slice(-4),
      { role: "user", content: `السؤال: ${text}\n\nنتائج البحث:\n${ctx}` },
    ];
    const content = await callAI(msgs, { temperature: 0.3 });
    return { content, meta: results.length ? { sources: results } : null };
  }

  const content = await callAI([{ role: "system", content: system }, ...history], {
    temperature: service === "code" || service === "translate" ? 0.2 : 0.7,
  });
  return { content, meta: options.mode ? { mode: options.mode } : null };
}

export async function POST(req: Request) {
  const clientId = req.headers.get("x-client-id") ?? "";
  if (clientId.length < 8 || clientId.length > 100) {
    return NextResponse.json({ error: "معرّف العميل غير صالح" }, { status: 400 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }

  const service = body.service ?? "";
  const text = (body.message ?? "").trim();
  if (!SERVICE_MAP[service]) return NextResponse.json({ error: "خدمة غير معروفة" }, { status: 400 });
  if (!text) return NextResponse.json({ error: "الرسالة فارغة" }, { status: 400 });
  if (text.length > 8000) return NextResponse.json({ error: "الرسالة طويلة بزاف" }, { status: 400 });

  const options: Record<string, string> = {};
  for (const [k, v] of Object.entries(body.options ?? {})) {
    if (typeof v === "string" && v.length < 30) options[k] = v;
  }

  // Conversation
  let conversationId = body.conversationId ?? null;
  if (conversationId) {
    if (!UUID_RE.test(conversationId)) return NextResponse.json({ error: "محادثة غير صالحة" }, { status: 400 });
    const [c] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.clientId, clientId)));
    if (!c) return NextResponse.json({ error: "المحادثة غير موجودة" }, { status: 404 });
  } else {
    const [c] = await db
      .insert(conversations)
      .values({ clientId, service, title: text.replace(/\s+/g, " ").slice(0, 60) })
      .returning({ id: conversations.id });
    conversationId = c.id;
  }

  const [userRow] = await db
    .insert(messages)
    .values({ conversationId, role: "user", content: text })
    .returning();

  const recent = await db
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(12);
  const history: ChatMsg[] = recent
    .reverse()
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.content.slice(0, 6000) }));

  try {
    const { content, meta } = await generate(service, text, options, history);
    const [assistantRow] = await db
      .insert(messages)
      .values({ conversationId, role: "assistant", content, meta })
      .returning();
    await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));
    return NextResponse.json({ conversationId, userMessage: userRow, assistant: assistantRow });
  } catch (e) {
    const msg = e instanceof AIError ? e.message : "وقع خطأ غير متوقع";
    const status = e instanceof AIError && e.kind === "rate_limit" ? 429 : 502;
    return NextResponse.json({ error: msg, conversationId, userMessage: userRow }, { status });
  }
}
