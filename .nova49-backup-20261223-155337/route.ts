import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, hashPassword, isEmail, normalizeEmail } from "@/lib/auth";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

type Body = { name?: string; email?: string; password?: string; locale?: string; theme?: string };

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }

  const name = (body.name ?? "").trim();
  const email = normalizeEmail(body.email ?? "");
  const password = body.password ?? "";

  if (name.length < 2 || name.length > 60) {
    return NextResponse.json({ errorCode: "auth_name_short" }, { status: 400 });
  }
  if (!isEmail(email)) {
    return NextResponse.json({ errorCode: "auth_email_invalid" }, { status: 400 });
  }
  if (password.length < 8 || password.length > 200) {
    return NextResponse.json({ errorCode: "auth_password_short" }, { status: 400 });
  }

  const locale = isLocale(body.locale) ? body.locale : DEFAULT_LOCALE;
  const theme = body.theme === "dark" ? "dark" : "light";

  try {
    const [created] = await db
      .insert(users)
      .values({ name, email, passwordHash: hashPassword(password), locale, theme })
      .returning({ id: users.id, name: users.name, email: users.email, locale: users.locale, theme: users.theme });
    await createSession(created.id);
    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    const err = error as { code?: string; cause?: { code?: string } };
    if (err?.code === "23505" || err?.cause?.code === "23505") {
      return NextResponse.json({ errorCode: "auth_email_taken" }, { status: 409 });
    }
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }
}
