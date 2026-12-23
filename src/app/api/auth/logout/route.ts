import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  await destroySession().catch(() => null);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
