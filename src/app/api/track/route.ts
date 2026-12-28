/**
 * POST /api/track — تسجيل زيارة واحدة.
 * كيرجّع 204 دايماً (حتى إلا وقع خطأ) باش ما نكسروش الواجهة أبداً.
 * ما كيسجّلش: bots · /api/* · /stats · IP خام (غير hash).
 */
import {
  deviceFromUA,
  recordVisit,
  visitorFingerprint,
  type VisitSource,
} from "@/lib/visits";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BOT =
  /bot\b|crawler|spider|crawling|headless|lighthouse|pingdom|uptime|monitor|curl\/|wget\/|python-requests|axios\/|node-fetch|go-http-client/i;

const noContent = () => new Response(null, { status: 204 });

export async function POST(req: Request) {
  try {
    const ua = req.headers.get("user-agent") ?? "";
    if (!ua || BOT.test(ua)) return noContent();

    const ip =
      (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
      req.headers.get("x-real-ip") ||
      "0.0.0.0";

    let path = "/";
    let source: VisitSource = "web";
    try {
      const body = (await req.json()) as { path?: unknown; source?: unknown };
      if (typeof body?.path === "string" && body.path.trim()) {
        path = body.path.trim().split("?")[0].slice(0, 160);
      }
      if (body?.source === "app" || body?.source === "web") source = body.source;
    } catch {
      /* body ماشي JSON — كنعتمد على الافتراضي */
    }

    if (!path.startsWith("/")) path = "/" + path;
    if (path.startsWith("/stats") || path.startsWith("/api/")) return noContent();

    const country = (req.headers.get("x-vercel-ip-country") ?? "").toUpperCase() || null;
    const day = new Date().toISOString().slice(0, 10);

    await recordVisit({
      visitor: visitorFingerprint(ip, ua, day),
      path,
      country,
      device: deviceFromUA(ua),
      source,
      day,
    });
    return noContent();
  } catch {
    return noContent();
  }
}

/** GET = ماشي مسموح، بصح ما نرجعوش خطأ فـ الكونسول. */
export async function GET() {
  return noContent();
}
