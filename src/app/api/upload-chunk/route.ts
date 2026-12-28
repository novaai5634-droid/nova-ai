import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { CHUNK_BYTES, MAX_CHUNKS, putChunk } from "@/lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** POST /api/upload-chunk  { uploadId, idx, data(base64) } — جزء من ملف كبير */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });

    let body: { uploadId?: string; idx?: number; data?: string };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
    }
    const uploadId = (body.uploadId ?? "").trim();
    const idx = Number(body.idx);
    const b64 = (body.data ?? "").replace(/^data:[^;]+;base64,/, "");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(uploadId)) {
      return NextResponse.json({ errorCode: "bad_request", detail: "uploadId" }, { status: 400 });
    }
    if (!Number.isInteger(idx) || idx < 0 || idx >= MAX_CHUNKS) {
      return NextResponse.json({ errorCode: "bad_index" }, { status: 400 });
    }
    if (!b64) return NextResponse.json({ errorCode: "bad_request", detail: "data" }, { status: 400 });

    const buf = Buffer.from(b64, "base64");
    if (buf.length > CHUNK_BYTES) {
      return NextResponse.json({ errorCode: "chunk_too_large" }, { status: 413 });
    }
    await putChunk(uploadId, idx, buf);
    return NextResponse.json({ ok: true, idx, bytes: buf.length });
  } catch (e) {
    return NextResponse.json(
      { errorCode: "chunk_failed", detail: String((e as Error)?.message ?? e).slice(0, 120) },
      { status: 200 },
    );
  }
}
