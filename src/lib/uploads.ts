/**
 * uploads.ts — تخزين مؤقت للملفات الكبيرة على شكل أجزاء (Chunks).
 *
 * علاش: Vercel كيحدّ جسم الطلب فـ ~4.5MB ⇒ ملف 50MB ما يمشيش فـ طلب واحد.
 * الحل: الكليان كيقطّع الملف لأجزاء 2.5MB، كل جزء كيتخزّن فـ Postgres،
 * و من بعد /api/extract كيجمعهم و كيقرا الملف.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db";

export const CHUNK_BYTES = 2_500_000; // 2.5MB خام ≈ 3.4MB base64 (تحت سقف Vercel 4.5MB)
export const MAX_FILE_BYTES = 50_000_000; // 50MB
export const MAX_CHUNKS = 24;

let ensured = false;

export async function ensureUploadTable(): Promise<void> {
  if (ensured) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS nova_upload_chunks (
      upload_id text NOT NULL,
      idx integer NOT NULL,
      data bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (upload_id, idx)
    )
  `);
  ensured = true;
}

export async function putChunk(uploadId: string, idx: number, buf: Buffer): Promise<void> {
  await ensureUploadTable();
  await db.execute(sql`
    INSERT INTO nova_upload_chunks (upload_id, idx, data)
    VALUES (${uploadId}, ${idx}, ${buf})
    ON CONFLICT (upload_id, idx) DO UPDATE SET data = EXCLUDED.data
  `);
}

export async function getParts(uploadId: string): Promise<Buffer[]> {
  await ensureUploadTable();
  const res = await db.execute<{ idx: number; data: Buffer }>(sql`
    SELECT idx, data FROM nova_upload_chunks WHERE upload_id = ${uploadId} ORDER BY idx ASC
  `);
  const rows = (res as unknown as { rows: Array<{ idx: number; data: Buffer }> }).rows ?? [];
  return rows.map((r) => Buffer.from(r.data));
}

export async function dropUpload(uploadId: string): Promise<void> {
  await ensureUploadTable();
  await db.execute(sql`DELETE FROM nova_upload_chunks WHERE upload_id = ${uploadId}`);
  // تنضيف دوري للأجزاء القديمة (ساعة)
  await db
    .execute(sql`DELETE FROM nova_upload_chunks WHERE created_at < now() - interval '1 hour'`)
    .catch(() => undefined);
}
