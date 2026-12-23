import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, normalizeEmail, verifyPassword } from "@/lib/auth";
import { clientIp, rateLimit, sleep } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Body = { email?: string; password?: string };

/** زمن ثابت للفشل: باش ما تتعرّفش واش الإيميل موجود من سرعة الرد. */
const FAIL_DELAY_MS = 250;

function fail(status: number, errorCode: string) {
  return NextResponse.json({ errorCode }, { status });
}

export async function POST(req: Request) {
  // 1) حد المحاولات: 8 محاولات / 5 دقايق لكل IP
  const rl = rateLimit(`login:${clientIp(req)}`, 60, 5 * 60_000);
  if (!rl.ok) {
    await sleep(FAIL_DELAY_MS);
    return NextResponse.json(
      { errorCode: "auth_too_many_attempts" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return fail(400, "bad_request");
  }

  const email = normalizeEmail(typeof body.email === "string" ? body.email : "");
  const password = typeof body.password === "string" ? body.password : "";

  // 2) تحقق من الطول (يمنع حقن hashes ضخمة تستهلك CPU)
  if (!email || !password || password.length > 200 || email.length > 254) {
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

  // 3) نفس المسار بالضبط فالحالتين + نفس التأخير
  if (!row || !row.passwordHash || !verifyPassword(password, row.passwordHash)) {
    await sleep(FAIL_DELAY_MS);
    return fail(401, "auth_bad_credentials");
  }

  await createSession(row.id);
  const { passwordHash: _hash, ...user } = row;
  void _hash;
  return NextResponse.json({ user });
}
