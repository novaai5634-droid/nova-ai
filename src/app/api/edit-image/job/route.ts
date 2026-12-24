import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { cancelHordeEdit, checkHordeEdit } from "@/lib/horde";
import { checkModelscopeTask } from "@/lib/modelscope";
import { checkFreeAIJob } from "@/lib/img-edit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const provider = (url.searchParams.get("p") ?? "horde").toLowerCase();

  const out =
    provider === "modelscope"
      ? await checkModelscopeTask(id)
      : provider === "freeai"
        ? await checkFreeAIJob(id)
        : await checkHordeEdit(id);
  return NextResponse.json({ ...out, provider });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ errorCode: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const provider = (url.searchParams.get("p") ?? "horde").toLowerCase();
  if (provider !== "horde") return NextResponse.json({ canceled: false });
  const ok = await cancelHordeEdit(id);
  return NextResponse.json({ canceled: ok });
}
