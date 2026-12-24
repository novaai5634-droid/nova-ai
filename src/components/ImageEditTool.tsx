"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";

/**
 * ImageEditTool — أداة تعديل الصور (شاشة مستقلة)
 * ------------------------------------------------------------------
 * • سحب/اختيار صورة ⇒ ضغط تلقائي لـ 1024px
 * • تعليمة بالعربية ولا الإنجليزية + اقتراحات جاهزة
 * • مقارنة قبل/بعد + تحميل النتيجة + «زيد عدّل» (تعديل متسلسل)
 * • إلا كمُلات الحصص: كيتحوّل أوتوماتيك لـ طابور مجاني و كيبقى كيسقسي
 */

type Phase = "idle" | "uploading" | "working" | "queued" | "done" | "error";

const MAX_SIDE = 1024;

async function toDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("not_image");
  const raw = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ""));
    fr.onerror = () => reject(new Error("read_failed"));
    fr.readAsDataURL(file);
  });
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode_failed"));
      el.src = raw;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return raw;
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.88);
  } catch {
    return raw;
  }
}

const PRESETS = [
  "خليها احترافية بجودة استوديو",
  "بدّل الخلفية لخلفية بيضاء نظيفة",
  "دير ليه ستايل أنمي",
  "زيد لوحة مكتوب فيها NOVA",
  "حسّن الإضاءة و الألوان",
  "حيد الخلفية و خليها شفافة",
];

export default function ImageEditTool() {
  const { t, dir } = useApp();
  const [phase, setPhase] = useState<Phase>("idle");
  const [before, setBefore] = useState<string>("");
  const [after, setAfter] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [err, setErr] = useState("");
  const [queuePos, setQueuePos] = useState<number | null>(null);
  const [queueProvider, setQueueProvider] = useState<string>("");
  const [mode, setMode] = useState<"auto" | "horde">("auto");
  const [eta, setEta] = useState<number | null>(null);
  const [jobId, setJobId] = useState<string>("");
  const [model, setModel] = useState("");
  const [showCompare, setShowCompare] = useState(true);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const onPick = useCallback(async (file?: File | null) => {
    if (!file) return;
    setErr("");
    setAfter("");
    setPhase("uploading");
    try {
      const url = await toDataUrl(file);
      setBefore(url);
      setPhase("idle");
    } catch (e) {
      setErr(e instanceof Error && e.message === "not_image" ? "خاصك تصورة (jpg/png/webp)." : "ما قدرتش نقرا الصورة.");
      setPhase("error");
    }
  }, []);

  const poll = useCallback((jobId: string, provider: string) => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(async () => {
      try {
        const r = await fetch(
          `/api/edit-image/job?id=${encodeURIComponent(jobId)}&p=${encodeURIComponent(provider)}`,
          { cache: "no-store" },
        );
        const j = (await r.json()) as {
          state?: string;
          position?: number;
          etaSeconds?: number;
          image?: string;
          detail?: string;
        };
        if (typeof j.etaSeconds === "number") setEta(j.etaSeconds);
        if (j.state === "done" && j.image) {
          window.clearInterval(pollRef.current!);
          pollRef.current = null;
          setAfter(j.image);
          setPhase("done");
          setQueuePos(null);
        } else if (j.state === "failed") {
          window.clearInterval(pollRef.current!);
          pollRef.current = null;
          setErr("الطابور المجاني ما قدرش يكمل الصورة. جرّب مرة أخرى." );
          setPhase("error");
        } else if (typeof j.position === "number") {
          setQueuePos(j.position);
        }
      } catch {
        /* كنعاودو فـ الدورة الجاية */
      }
    }, provider === "horde" ? 8000 : 4000);
  }, []);

  const run = useCallback(async () => {
    if (!before) {
      setErr("اختار تصورة أولاً.");
      return;
    }
    if (prompt.trim().length < 3) {
      setErr("كتب شنو بغيتي تبدّل (3 حروف على الأقل).");
      return;
    }
    setErr("");
    setPhase("working");
    setQueuePos(null);
    try {
      const r = await fetch("/api/edit-image", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          image: before,
          prompt: prompt.trim(),
          ...(mode === "horde" ? { provider: "horde" } : {}),
        }),
      });
      const j = (await r.json()) as {
        image?: string;
        model?: string;
        queued?: boolean;
        jobId?: string;
        provider?: string;
        errorCode?: string;
        detail?: string;
      };
      if (r.status === 202 && j.queued && j.jobId) {
        setPhase("queued");
        setQueueProvider(j.provider ?? "horde");
        setJobId(j.jobId);
        poll(j.jobId, j.provider ?? "horde");
        return;
      }
      if (!r.ok || !j.image) {
        const code = j.errorCode ?? "";
        setErr(
          code === "too_large"
            ? "الصورة كبيرة بزاف — جرّب وحدة أصغر."
            : code === "quota"
              ? "الحصص المجانية كملات دابا 🌙 عاود من بعد 00:00 UTC."
              : "ما قدرتش نعدّل الصورة دابا. جرّب تعليمة أبسط.",
        );
        setPhase("error");
        return;
      }
      setAfter(j.image);
      setModel(j.model ?? "");
      setPhase("done");
    } catch {
      setErr("مشكل فـ الاتصال. تحقق من النت و عاود.");
      setPhase("error");
    }
  }, [before, prompt, poll, mode]);

  const download = useCallback(() => {
    if (!after) return;
    const a = document.createElement("a");
    a.href = after;
    a.download = `nova-edit-${Date.now()}.png`;
    a.click();
  }, [after]);

  const restart = useCallback(() => {
    setBefore("");
    setAfter("");
    setPrompt("");
    setErr("");
    setModel("");
    setPhase("idle");
  }, []);

  const busy = phase === "working" || phase === "queued" || phase === "uploading";

  return (
    <div dir={dir} className="mx-auto w-full max-w-5xl px-3 pb-28 pt-4 sm:px-5">
      <header className="mb-4">
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t("editToolTitle")}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("editToolSub")}</p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {/* ------- الإدخال ------- */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs dark:border-white/10 dark:bg-[#121522]">
          {!before ? (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                void onPick(e.dataTransfer.files?.[0]);
              }}
              className={`flex h-64 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition ${
                drag
                  ? "border-violet-500 bg-violet-500/10"
                  : "border-slate-300 hover:border-violet-400 dark:border-white/15"
              }`}
            >
              <span className="text-3xl">🖼️</span>
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("editChoose")}</span>
              <span className="text-xs text-slate-400">JPG · PNG · WEBP — حتى 10 ميغا</span>
            </button>
          ) : (
            <div className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={before} alt="before" className="max-h-64 w-full rounded-xl object-contain bg-slate-50 dark:bg-black/20" />
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">{t("editBefore")}</span>
                <button type="button" onClick={restart} className="text-[11px] font-semibold text-violet-600 hover:underline dark:text-violet-400">
                  {t("editChange")}
                </button>
              </div>
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void onPick(e.target.files?.[0])}
          />
        </section>

        {/* ------- النتيجة ------- */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs dark:border-white/10 dark:bg-[#121522]">
          <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl bg-slate-50 dark:bg-black/20">
            {after ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={after} alt="after" className="max-h-64 w-full object-contain" />
            ) : phase === "queued" ? (
              <div className="px-4 text-center">
                <div className="mb-2 text-2xl">⏳</div>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("editQueued")}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {queuePos !== null ? `المكان فـ الطابور: ${queuePos}` : "كنسناو…"}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {queueProvider === "modelscope" || queueProvider === "freeai"
                    ? "غادي تاخد 20–60 ثانية تقريباً. خلي الصفحة مفتوحة."
                    : eta !== null
                      ? `الوقت المتوقع: ~${Math.max(1, Math.round(eta / 60))} دقيقة`
                      : t("editQueuedHint")}
                </p>
                {queueProvider === "horde" && jobId && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await fetch(`/api/edit-image/job?id=${encodeURIComponent(jobId)}&p=horde`, {
                          method: "DELETE",
                        });
                      } catch {
                        /* ignore */
                      }
                      if (pollRef.current) window.clearInterval(pollRef.current);
                      pollRef.current = null;
                      setPhase("idle");
                      setQueuePos(null);
                      setEta(null);
                    }}
                    className="mt-2 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300"
                  >
                    ✕ إلغاء
                  </button>
                )}
              </div>
            ) : busy ? (
              <div className="text-center">
                <span className="mx-auto mb-2 block h-7 w-7 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
                <p className="text-xs text-slate-500">{t("editWorking")}</p>
              </div>
            ) : (
              <p className="px-4 text-center text-xs text-slate-400">{t("editEmpty")}</p>
            )}
          </div>

          {after && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-violet-600 dark:text-violet-400">
                {t("editAfter")} {model ? `· ${model.split("/").pop()}` : ""}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCompare((v) => !v)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                >
                  {showCompare ? t("editHideBefore") : t("editShowBefore")}
                </button>
                <button
                  type="button"
                  onClick={download}
                  className="rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-violet-500"
                >
                  ⬇ {t("editDownload")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBefore(after);
                    setAfter("");
                    setPrompt("");
                    setPhase("idle");
                  }}
                  className="rounded-lg border border-violet-500/40 px-2.5 py-1 text-[11px] font-bold text-violet-600 dark:text-violet-400"
                >
                  ↻ {t("editAgain")}
                </button>
              </div>
            </div>
          )}

          {showCompare && before && after && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={before} alt="before-small" className="h-20 w-full rounded-lg object-cover" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={after} alt="after-small" className="h-20 w-full rounded-lg object-cover" />
            </div>
          )}
        </section>
      </div>

      {/* ------- التعليمة ------- */}
      <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs dark:border-white/10 dark:bg-[#121522]">
        <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{t("editInstruction")}</label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          maxLength={400}
          placeholder={t("editPlaceholder")}
          className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-white/10 dark:bg-black/20 dark:text-slate-100"
        />
        <div className="mt-2 flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500">الوضع:</span>
          {([
            { id: "auto", label: "⚡ سريع" },
            { id: "horde", label: "🕓 طابور مجاني (بلا حد)" },
          ] as const).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                mode === m.id
                  ? "bg-violet-600 text-white"
                  : "border border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-300"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPrompt(p)}
              className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:border-violet-400 hover:text-violet-600 dark:border-white/10 dark:text-slate-300"
            >
              {p}
            </button>
          ))}
        </div>

        {err && <p className="mt-2 rounded-lg bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400">{err}</p>}

        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || !before}
          className="mt-3 w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-md disabled:opacity-50"
        >
          {busy ? t("editWorking") : `✨ ${t("editRun")}`}
        </button>
      </section>
    </div>
  );
}
