import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  checkFreeAIJob,
  editConfigStatus,
  editImage,
  editWithProvider,
  isEditConfigured,
  MODELS,
  providersStatus,
  parseDataUrl,
  submitFreeAIEdit,
} from "@/lib/img-edit";
import { hordeEnabled, hordeRegistered, hordeUser, submitHordeEdit } from "@/lib/horde";
import { modelscopeEnabled, submitModelscopeEdit, modelscopeModel } from "@/lib/modelscope";
import { geminiEnabled, geminiModel } from "@/lib/gemini-image";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Body = { image?: string; prompt?: string; provider?: string };

export async function GET(req: Request) {
  // تشخيص: سميّات المتغيرات + النطاقات (بلا حتى قيمة سرية)
  const status = editConfigStatus();
  const wantHorde = new URL(req.url).searchParams.get("horde");
  const hordeInfo = await (wantHorde ? hordeUser() : Promise.resolve(null));
  return NextResponse.json({
    ...status,
    model: MODELS.flux,
    providers: {
      ...providersStatus(),
      modelscope: modelscopeEnabled(),
      gemini: geminiEnabled(),
    },
    modelscopeModel: modelscopeEnabled() ? modelscopeModel() : null,
    geminiModel: geminiEnabled() ? geminiModel() : null,
    horde: { enabled: hordeEnabled(), registered: hordeRegistered(), user: hordeInfo },
    // تشخيص: سميّات المتغيرات الموجودة فـ وقت التشغيل (بلا أي قيمة سرية)
    envNames: Object.keys(process.env)
      .filter((k) => /MODELSCOPE|FREEAI|FREE_AI|HORDE|GEMINI|GOOGLE|CLOUD|CF_|AI_SLOT|POLLINATIONS|OPENROUTER|NVIDIA/i.test(k))
      .sort(),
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

  // 🕓 اختيار المستعمل: الطابور المجاني بلا حد مباشرة
  if (body.provider === "horde") {
    if (!hordeEnabled()) return NextResponse.json({ errorCode: "disabled" }, { status: 503 });
    const parsed = parseDataUrl(image);
    if (!parsed) return NextResponse.json({ errorCode: "bad_image" }, { status: 400 });
    const job = await submitHordeEdit(Buffer.from(parsed.bytes).toString("base64"), prompt);
    if (!job.ok) return NextResponse.json({ errorCode: "failed", detail: job.reason.slice(0, 200) }, { status: 400 });
    return NextResponse.json({ queued: true, jobId: job.id, provider: "horde" }, { status: 202 });
  }

  // تشخيص: إلا طلب مزوّد معيّن بالضبط، ما كنديروش الاحتياطي
  const out = body.provider
    ? await editWithProvider(body.provider, image, prompt)
    : await editImage(image, prompt);

  // مزوّد async (modelscope) فـ وضع التشخيص ⇒ كنرجعو الـ jobId
  if (!out.ok && out.reason.startsWith("modelscope_async:")) {
    return NextResponse.json(
      { queued: true, jobId: out.reason.slice("modelscope_async:".length), provider: "modelscope" },
      { status: 202 },
    );
  }
  if (!out.ok) {
    const r = out.reason || "";
    if (r === "too_large" || r === "bad_image") {
      return NextResponse.json({ errorCode: r, detail: r }, { status: 400 });
    }

    const chainErrors: string[] = [r];

    // 🥇 ModelScope (Qwen-Image-Edit) — أكبر حصة مجانية (~250/يوم): async
    if (modelscopeEnabled()) {
      const ms = await submitModelscopeEdit(image, prompt);
      if (ms.ok) {
        return NextResponse.json(
          { queued: true, jobId: ms.id, provider: "modelscope", detail: r.slice(0, 160) },
          { status: 202 },
        );
      }
      chainErrors.push(ms.reason);
    }

    // 🥈 Free.ai — async (كيروسل job_id)
    if (providersStatus().freeai) {
      const fa = await submitFreeAIEdit(image, prompt);
      if (fa.ok) {
        return NextResponse.json(
          { queued: true, jobId: fa.id, provider: "freeai", detail: chainErrors.join(" | ").slice(0, 400) },
          { status: 202 },
        );
      }
      chainErrors.push(fa.reason);
    }

    // آخر حل: الطابور المجاني (AI Horde) — بلا حد و لكن بطيء
    if (hordeEnabled()) {
      const parsed = parseDataUrl(image);
      if (parsed) {
        const b64 = Buffer.from(parsed.bytes).toString("base64");
        const job = await submitHordeEdit(b64, prompt);
        if (job.ok) {
          return NextResponse.json(
            { queued: true, jobId: job.id, provider: "horde", detail: chainErrors.join(" | ").slice(0, 300) },
            { status: 202 },
          );
        }
      }
    }

    const joined = chainErrors.join(" | ");
    const quota = /429|quota|neurons|4006|3040|limit/i.test(joined);
    const code = quota ? "quota" : "failed";
    return NextResponse.json({ errorCode: code, detail: joined.slice(0, 300) }, { status: quota ? 503 : 400 });
  }
  return NextResponse.json({ image: out.dataUrl, model: out.model, neurons: out.neurons ?? null });
}
