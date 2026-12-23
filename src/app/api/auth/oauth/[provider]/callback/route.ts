import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, users } from "@/db/schema";
import { createSession } from "@/lib/auth";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n";
import { credentials, exchangeCode, fetchProfile, isProvider } from "@/lib/oauth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ provider: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { provider } = await params;
  const url = new URL(req.url);
  const fail = (reason: string) => NextResponse.redirect(new URL(`/?auth_error=${reason}`, url.origin));

  if (!isProvider(provider) || !credentials(provider)) return fail("provider");

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const jar = await cookies();
  const saved = jar.get("nova_oauth_state")?.value;

  if (!code || !state || saved !== `${provider}:${state}`) return fail("state");
  jar.delete("nova_oauth_state");

  let profile;
  try {
    const redirectUri = `${url.origin}/api/auth/oauth/${provider}/callback`;
    const token = await exchangeCode(provider, code, redirectUri);
    profile = await fetchProfile(provider, token);
  } catch {
    return fail("exchange");
  }

  if (!profile.id) return fail("profile");

  const linkUserId = jar.get("nova_oauth_link")?.value ?? null;
  jar.delete("nova_oauth_link");

  try {
    const [existing] = await db
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(and(eq(accounts.provider, provider), eq(accounts.providerAccountId, profile.id)))
      .limit(1);

    let userId: string;

    if (linkUserId) {
      if (existing && existing.userId !== linkUserId) return fail("already_linked");
      if (!existing) {
        await db.insert(accounts).values({ userId: linkUserId, provider, providerAccountId: profile.id });
      }
      userId = linkUserId;
    } else if (existing) {
      userId = existing.userId;
    } else {
      const email = profile.email?.toLowerCase() ?? null;
      let foundUserId: string | null = null;

      if (email) {
        const [byEmail] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
        foundUserId = byEmail?.id ?? null;
      }

      if (foundUserId) {
        userId = foundUserId;
      } else {
        const localeCookie = jar.get("nova_locale")?.value;
        const themeCookie = jar.get("nova_theme")?.value;
        const fallbackEmail = email ?? `${provider}-${profile.id}@users.noreply.local`;
        const [created] = await db
          .insert(users)
          .values({
            email: fallbackEmail,
            name: profile.name?.trim() || fallbackEmail.split("@")[0],
            passwordHash: null,
            locale: isLocale(localeCookie) ? localeCookie : DEFAULT_LOCALE,
            theme: themeCookie === "dark" ? "dark" : "light",
          })
          .returning({ id: users.id });
        userId = created.id;
      }

      await db
        .insert(accounts)
        .values({ userId, provider, providerAccountId: profile.id })
        .onConflictDoNothing();
    }

    const sessionToken = await createSession(userId);

    const fromApp = jar.get("nova_app_oauth")?.value === "1";
    if (fromApp) {
      jar.delete("nova_app_oauth");
      return NextResponse.redirect(new URL(`/app-auth?t=${encodeURIComponent(sessionToken)}`, url.origin));
    }

    return NextResponse.redirect(new URL("/", url.origin));
  } catch {
    return fail("server");
  }
}
