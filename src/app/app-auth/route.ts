import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { SESSION_COOKIE, tokenHash } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * جسر تسجيل الدخول للتطبيق:
 * Google كيبلوكي OAuth داخل WebView (400 disallowed_useragent)، علاش كنحلو
 * صفحة جوجل فـ المتصفّح، و من بعد كنرجّعو التوكن هنا — و هاد المسار كيسجّل
 * الكوكي داخل WebView تاع التطبيق.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("t") ?? "";

  if (!token || token.length < 20) {
    return NextResponse.redirect(new URL("/", url.origin));
  }

  const [row] = await db
    .select({ expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, tokenHash(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);

  if (!row) {
    return NextResponse.redirect(new URL("/?auth_error=session", url.origin));
  }

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: row.expiresAt,
  });

  return NextResponse.redirect(new URL("/", url.origin));
}
