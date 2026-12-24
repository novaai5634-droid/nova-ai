import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { editConfigStatus, editImage, isEditConfigured } from "@/lib/img-edit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Body = { image?: string; prompt?: string };

export async function GET() {
  // تشخيص: سميّات المتغيرات + النطاقات (بلا حتى قيمة سرية)
  const status = editConfigStatus();
  return NextResponse.json({ ...status, model: "@cf/black-forest-labs/flux-2-klein-9b" });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });

  if (!isEditConfigured()) {
    return NextResponse.json({ errorCode: "not_configured" }, { status: 503 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });
  }

  const image = body.image ?? "";
  const prompt = (body.prompt ?? "").trim();
  if (!image.startsWith("data:image/")) return NextResponse.json({ errorCode: "bad_image" }, { status: 400 });
  if (!prompt) return NextResponse.json({ errorCode: "bad_request" }, { status: 400 });

  const out = await editImage(image, prompt);
  if (!out.ok) {
    const code = out.reason === "too_large" ? "too_large" : out.reason === "bad_image" ? "bad_image" : "failed";
    return NextResponse.json({ errorCode: code, detail: out.reason.slice(0, 200) }, { status: 400 });
  }
  return NextResponse.json({ image: out.dataUrl, model: out.model });
}
