import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { editConfigStatus, editImage, isEditConfigured, MODELS } from "@/lib/img-edit";
import type { EditEngine } from "@/lib/img-edit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Body = { image?: string; prompt?: string; engine?: string };

export async function GET() {
  // تشخيص: سميّات المتغيرات + النطاقات (بلا حتى قيمة سرية)
  const status = editConfigStatus();
  return NextResponse.json({
    ...status,
    model: MODELS.flux,
    fallbackModel: MODELS.sdxl,
    engine: (process.env.EDIT_ENGINE ?? "flux").toLowerCase(),
  });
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

  const engine: EditEngine =
    body.engine === "sdxl" || body.engine === "flux" ? (body.engine as EditEngine) : "auto";

  const out = await editImage(image, prompt, engine);
  if (!out.ok) {
    const r = out.reason || "";
    const quota = /429|quota|neurons|4006|3040|limit/i.test(r);
    const code =
      r === "too_large" ? "too_large" : r === "bad_image" ? "bad_image" : quota ? "quota" : "failed";
    return NextResponse.json(
      { errorCode: code, detail: r.slice(0, 200) },
      { status: quota ? 503 : 400 },
    );
  }
  return NextResponse.json({ image: out.dataUrl, model: out.model, neurons: out.neurons ?? null });
}
