import { db } from "@/db";
import { sql } from "drizzle-orm";
import { getSystemPoolStats } from "@/lib/ai";

export const dynamic = "force-dynamic";

export async function GET() {
  let dbOk = false;
  try {
    await db.execute(sql`select 1`);
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const aiPool = getSystemPoolStats();

  return Response.json(
    {
      ok: dbOk,
      db: dbOk ? "connected" : "error",
      aiPool,
    },
    { status: dbOk ? 200 : 500 },
  );
}
