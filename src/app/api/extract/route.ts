import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { extractFileText } from "@/lib/file-text";
import { dropUpload, getParts } from "@/lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 50_000_000; // 50 MB (الأجزاء كتجمع من Postgres)

/** POST /api/extract  { name, data(base64) } ⇒ { text, pages, chars, quality } */
export async function POST(req: Request) {
  try {
    return await handle(req);
  } catch (e) {
    // حتى إلا وقع شي حاجة غير متوقّعة: نرجّعو JSON، عمرنا ما نخلّيو 500 خاوي
    return NextResponse.json(
      { errorCode: "crash", detail: String((e as Error)?.message ?? e).slice(0, 160) },
      { status: 200 },
    );
  }
}

async function handle(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });

  let body: { name?: string; data?: string; uploadId?: string };
  try {
    body = (await req.json()) as { name?: string; data?: string; uploadId?: string };
  } catch {
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }
  let buf: Buffer;
  if (body.uploadId) {
    // ملف كبير: كنجمعو الأجزاء من Postgres
    try {
      const parts = await getParts(body.uploadId);
      void dropUpload(body.uploadId);
      if (!parts.length) return NextResponse.json({ errorCode: "no_chunks" }, { status: 200 });
      buf = Buffer.concat(parts);
    } catch (e) {
      return NextResponse.json(
        { errorCode: "assemble_failed", detail: String((e as Error)?.message ?? e).slice(0, 120) },
        { status: 200 },
      );
    }
  } else {
    const b64 = (body.data ?? "").replace(/^data:[^;]+;base64,/, "");
    if (!b64 || b64.length < 64) return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
    try {
      buf = Buffer.from(b64, "base64");
    } catch {
      return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
    }
  }
  if (buf.length > MAX_BYTES) return NextResponse.json({ errorCode: "too_large" }, { status: 413 });

  try {
    const r = await extractFileText(body.name ?? "file", buf);
    if (!r.text || r.text.length < 5) {
      return NextResponse.json(
        { errorCode: "no_text", kind: r.kind, chars: r.chars, note: r.note ?? "ما لقيناش نص فـ هاد الملف (ممكن يكون تصاور ماسحة)." },
        { status: 200 },
      );
    }
    return NextResponse.json({
      text: r.text.slice(0, 400_000),
      kind: r.kind,
      pages: r.pages ?? 0,
      chars: r.chars,
      quality: r.quality,
      note: r.note,
    });
  } catch (e) {
    return NextResponse.json(
      { errorCode: "extract_failed", detail: String((e as Error)?.message ?? e).slice(0, 120) },
      { status: 200 },
    );
  }
}
