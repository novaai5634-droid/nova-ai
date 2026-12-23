import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, normalizeEmail, verifyPassword } from "@/lib/auth";
import { clientIp, rateLimit, sleep } from "@/lib/rate-limit";
import { readBody } from "@/lib/read-body";

export const dynamic = "force-dynamic";

/** زمن ثابت للفشل: باش ما تتعرّفش واش الإيميل موجود من سرعة الرد. */
const FAIL_DELAY_MS = 250;

function fail(status: number, errorCode: string) {
  return NextResponse.json({ errorCode }, { status });
}

export async function POST(req: Request) {
  const rl = rateLimit(`login:${clientIp(req)}`, 60, 5 * 60_000);
  if (!rl.ok) {
    await sleep(FAIL_DELAY_MS);
    return NextResponse.json(
      { errorCode: "auth_too_many_attempts" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  // قراءة مرنة: JSON · form · multipart — بلا 400 bad_request
  const body = await readBody(req);

  const email = normalizeEmail(typeof body.email === "string" ? body.email : "");
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    await sleep(FAIL_DELAY_MS);
    return fail(400, "auth_fields_missing");
  }

  if (password.length > 200 || email.length > 254) {
    await sleep(FAIL_DELAY_MS);
    return fail(400, "auth_bad_credentials");
  }

  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      locale: users.locale,
      theme: users.theme,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!row || !row.passwordHash || !verifyPassword(password, row.passwordHash)) {
    await sleep(FAIL_DELAY_MS);
    return fail(401, "auth_bad_credentials");
  }

  await createSession(row.id);
  const { passwordHash: _hash, ...user } = row;
  void _hash;
  return NextResponse.json({ user });
}
