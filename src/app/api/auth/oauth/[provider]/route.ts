import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { authorizeUrl, credentials, isProvider, makeState } from "@/lib/oauth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ provider: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { provider } = await params;
  const url = new URL(req.url);

  if (!isProvider(provider) || !credentials(provider)) {
    return NextResponse.redirect(new URL("/?auth_error=provider", url.origin));
  }

  const jar = await cookies();
  const link = url.searchParams.get("link") === "1";

  // التطبيق كيحل هاد المسار فـ المتصفّح — نعلّمو باش الـ callback يرجّع التوكن للتطبيق
  if (url.searchParams.get("app") === "1") {
    jar.set("nova_app_oauth", "1", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
  }

  if (link) {
    const user = await getCurrentUser();
    if (!user) return NextResponse.redirect(new URL("/", url.origin));
    jar.set("nova_oauth_link", user.id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
  }

  const state = makeState();
  jar.set("nova_oauth_state", `${provider}:${state}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  const redirectUri = `${url.origin}/api/auth/oauth/${provider}/callback`;
  return NextResponse.redirect(authorizeUrl(provider, redirectUri, state));
}
