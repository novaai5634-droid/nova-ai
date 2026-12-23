import { NextResponse } from "next/server";
import { configuredProviders } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ providers: configuredProviders() });
}
