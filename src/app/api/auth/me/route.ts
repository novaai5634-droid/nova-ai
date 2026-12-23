import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });
  const linked = await db
    .select({ provider: accounts.provider })
    .from(accounts)
    .where(eq(accounts.userId, user.id));
  return NextResponse.json({ user: { ...user, accounts: linked.map((row) => row.provider) } });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });

  let body: { locale?: string; theme?: string; name?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }

  const patch: { locale?: string; theme?: string; name?: string } = {};
  if (isLocale(body.locale)) patch.locale = body.locale;
  if (body.theme === "light" || body.theme === "dark") patch.theme = body.theme;
  if (typeof body.name === "string" && body.name.trim().length >= 2 && body.name.trim().length <= 60) {
    patch.name = body.name.trim();
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }

  const [updated] = await db
    .update(users)
    .set(patch)
    .where(eq(users.id, user.id))
    .returning({ id: users.id, name: users.name, email: users.email, locale: users.locale, theme: users.theme });

  return NextResponse.json({ user: updated });
}
