import { db } from "@/db";
import { sql } from "drizzle-orm";
import { getSystemPoolStats } from "@/lib/ai";
import { sharedCacheStats } from "@/lib/cache-shared";
import { getUsageCounters } from "@/lib/usage";

export const dynamic = "force-dynamic";

/**
 * فحص الصحة.
 * العام (بلا token): كيرجّع غير حالة قاعدة البيانات — بلا أسماء مزوّدين،
 * بلا عدد مفاتيح، بلا أي تفاصيل داخلية.
 * للتفاصيل: لازم HEALTH_TOKEN فـ env + header `x-health-token` ولا `?token=`.
 */
export async function GET(req: Request) {
  let dbOk = false;
  try {
    await db.execute(sql`select 1`);
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const status = dbOk ? 200 : 500;
  // عدّادات فقط — بلا أسماء مزوّدين (قاعدة الخصوصية)
  const poolCounts = (() => {
    const p = getSystemPoolStats();
    return { configured: p.totalConfigured, available: p.available, free: p.freeConfigured };
  })();
  const secret = process.env.HEALTH_TOKEN ?? "";
  const url = new URL(req.url);
  const given = req.headers.get("x-health-token") ?? url.searchParams.get("token") ?? "";

  // بلا token مضبوط فـ البيئة → ما كاينش تفاصيل أبداً
  if (!secret || given !== secret) {
    return Response.json({ ok: dbOk, pool: poolCounts }, { status });
  }

  const aiPool = getSystemPoolStats();
  const cache = await sharedCacheStats();
  // nova54: عدّادات التوكنات — بلا أسماء مزوّدين، أرقام فقط
  const usage = getUsageCounters();
  return Response.json(
    {
      ok: dbOk,
      db: dbOk ? "connected" : "error",
      aiPool,
      cache,
      usage,
    },
    { status },
  );
}
