"use client";

import { useState } from "react";
import { useApp } from "./AppProvider";
import { LogoMark } from "./Logo";
import { Markdown } from "./Markdown";
import { serviceText } from "@/lib/i18n";
import type { Msg } from "@/lib/types";

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function CopyIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function DownloadIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function CheckIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function RefreshIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 21h5v-5" />
    </svg>
  );
}

function ThumbsUpIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h3" />
    </svg>
  );
}

function ThumbsDownIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 14V2" />
      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-3" />
    </svg>
  );
}

export function MessageRow({ m, onRetry }: { m: Msg; onRetry: (text: string) => void }) {
  const { t, locale } = useApp();
  const [copied, setCopied] = useState(false);
  const [rating, setRating] = useState<"up" | "down" | null>(m.meta?.rating ?? null);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correction, setCorrection] = useState("");
  const [correctionSaved, setCorrectionSaved] = useState(false);

  const rate = async (val: "up" | "down") => {
    const next = rating === val ? null : val;
    setRating(next);
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: m.id, rating: next }),
      });
    } catch {
      /* ignore */
    }
  };

  const submitCorrection = async () => {
    const clean = correction.trim();
    if (clean.length < 8) return;
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: m.id, rating: "down", correction: clean }),
      });
      if (res.ok) {
        setCorrectionSaved(true);
        setCorrectionOpen(false);
        setCorrection("");
      }
    } catch {
      /* feedback is optional */
    }
  };

  if (m.role === "user") {
    return (
      <div className="fade-up flex justify-start">
        <div
          dir="auto"
          className="max-w-[82%] sm:max-w-[72%] rounded-[20px] rounded-ss-[6px] bg-gradient-to-br from-violet-600 via-indigo-600 to-indigo-700 px-4 py-2.5 text-[14.5px] leading-relaxed text-white shadow-[0_8px_24px_-12px_rgba(67,56,202,0.8)] selection:bg-white/20"
        >
          {m.meta?.attachments && m.meta.attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {m.meta.attachments.map((att, i) =>
                (att.type ?? "").startsWith("image/") &&
                (att.content ?? "").startsWith("data:image/") ? (
                  // 📷 الصورة الأصلية (قبل التعديل) — كتّضغط عليها باش تتفتح بحجمها
                  <a key={att.name + i} href={att.content} target="_blank" rel="noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={att.content}
                      alt={att.name}
                      className="max-h-52 w-auto rounded-xl border border-white/25 object-cover shadow-sm"
                    />
                    <span className="mt-1 block text-[10px] opacity-75">🖼️ قبل</span>
                  </a>
                ) : (
                  <div
                    key={att.name + i}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 backdrop-blur-xs px-2 py-0.5 text-xs font-medium text-white"
                  >
                    <span>📄</span>
                    <span className="truncate max-w-[180px]">{att.name}</span>
                    <span className="text-[10px] opacity-75">({Math.round(att.size / 1024)} KB)</span>
                  </div>
                ),
              )}
            </div>
          )}
          <div className="whitespace-pre-wrap">{m.content}</div>
        </div>
      </div>
    );
  }

  const copyText = m.content || m.meta?.image?.prompt || "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  const downloadResponse = () => {
    if (!m.content) return;
    const blob = new Blob([m.content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nova-answer-${Date.now().toString(36)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const routed = m.meta?.auto && m.meta?.mode ? serviceText(locale, m.meta.mode).name : null;

  return (
    <div className="fade-up flex items-start gap-3">
      <div className="mt-1 shrink-0">
        <div className="p-1 rounded-2xl bg-gradient-to-br from-violet-500/15 to-cyan-500/10 ring-1 ring-violet-500/20 shadow-xs">
          <LogoMark size={24} />
        </div>
      </div>

      <div className="min-w-0 flex-1">
        {routed && (
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-violet-500/20 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-violet-600 dark:text-violet-300">
            <span>✦</span>
            <span>{t("modeAuto")}</span>
            <span className="opacity-40">→</span>
            <span>{routed}</span>
          </div>
        )}
        {m.meta?.reviewed && (
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <span aria-hidden="true">✓</span>
            <span>{t("reviewedByAI")}</span>
          </div>
        )}

        <div
          className={`rounded-[20px] rounded-ss-[6px] border px-4 py-3 sm:px-4.5 sm:py-3.5 shadow-xs ${
            m.error
              ? "border-rose-300/80 bg-rose-50/80 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-300"
              : "border-slate-200/80 bg-white dark:border-white/[0.07] dark:bg-[#0f121e]/85"
          }`}
        >
          {m.error ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-base">⚠️</span>
              <span>{m.content}</span>
            </div>
          ) : (
            <>
              {m.content ? <Markdown>{m.content}</Markdown> : null}
              {m.searching && !m.content ? (
                <div className="flex items-center gap-2 text-sm opacity-70">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  <span>🔎 كنقلّب فـ المصادر…</span>
                </div>
              ) : null}
              {m.streaming && !m.searching ? (
                <span className="ml-0.5 inline-block h-4 w-[2px] animate-pulse rounded-full bg-current align-middle opacity-70" />
              ) : null}
              {m.meta?.image && <ImageCard url={m.meta.image.url} prompt={m.meta.image.prompt} />}
            </>
          )}

          {/* Web Search Sources */}
          {m.meta?.sources && m.meta.sources.length > 0 && (
            <div className="mt-4 border-t border-slate-100 dark:border-white/[0.06] pt-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t("sources")}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {m.meta.sources.map((s, i) => (
                  <a
                    key={s.url + i}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#121522]/60 p-2.5 transition hover:border-violet-400/60 dark:hover:border-violet-500/40 hover:bg-slate-100 dark:hover:bg-white/[0.04]"
                  >
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-violet-500/10 text-[10px] font-extrabold text-violet-600 dark:text-violet-400">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {s.title}
                      </span>
                      <span className="block truncate text-[10px] text-slate-400 dark:text-slate-500" dir="ltr">
                        {hostOf(s.url)}
                      </span>
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Action bar below message */}
        <div className="mt-1.5 flex items-center gap-2.5 px-1 text-xs font-medium text-slate-400 dark:text-slate-500">
          {m.error && m.retryText ? (
            <button
              onClick={() => onRetry(m.retryText!)}
              className="flex items-center gap-1.5 transition hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>{t("retry")}</span>
            </button>
          ) : (
            <>
              <button
                onClick={copy}
                title={t("copy")}
                className="flex items-center gap-1.5 transition hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                {copied ? (
                  <>
                    <CheckIcon className="w-3.5 h-3.5 text-emerald-500" />
                    <span className="text-emerald-500">{t("copied")}</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="w-3.5 h-3.5" />
                    <span>{t("copy")}</span>
                  </>
                )}
              </button>

              {m.content ? (
                <button
                  onClick={downloadResponse}
                  title="تحميل الإجابة كملف Markdown"
                  className="flex items-center gap-1.5 transition hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <DownloadIcon className="w-3.5 h-3.5" />
                  <span>تحميل</span>
                </button>
              ) : null}

              {/* Feedback Buttons: Thumbs Up / Down */}
              <div className="flex items-center gap-1 ms-1 ps-1 border-s border-slate-200 dark:border-white/10">
                <button
                  onClick={() => rate("up")}
                  title="إجابة دقيقة ومفيدة 👍"
                  aria-label="مفيد"
                  className={`p-1 rounded-md transition cursor-pointer ${
                    rating === "up"
                      ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-bold"
                      : "hover:text-slate-700 dark:hover:text-slate-200"
                  }`}
                >
                  <ThumbsUpIcon className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={() => {
                    setRating("down");
                    setCorrectionOpen((open) => !open);
                    void rate("down");
                  }}
                  title="إجابة غير دقيقة 👎"
                  aria-label="غير دقيق"
                  className={`p-1 rounded-md transition cursor-pointer ${
                    rating === "down"
                      ? "text-rose-600 dark:text-rose-400 bg-rose-500/10 font-bold"
                      : "hover:text-slate-700 dark:hover:text-slate-200"
                  }`}
                >
                  <ThumbsDownIcon className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Regenerate Turn Button */}
              {m.retryText ? (
                <button
                  onClick={() => onRetry(m.retryText!)}
                  title="إعادة التوليد"
                  aria-label="إعادة التوليد"
                  className="flex items-center gap-1 transition hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer p-1"
                >
                  <RefreshIcon className="w-3.5 h-3.5" />
                  <span>إعادة</span>
                </button>
              ) : null}
            </>
          )}
        </div>

        {correctionOpen && !m.error && (
          <div className="mt-2 rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 dark:border-rose-900/40 dark:bg-rose-950/20">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200" htmlFor={`correction-${m.id}`}>
              {t("feedbackPrompt")}
            </label>
            <textarea
              id={`correction-${m.id}`}
              value={correction}
              onChange={(e) => setCorrection(e.target.value)}
              rows={2}
              maxLength={1000}
              className="mt-2 w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-rose-400 dark:border-white/10 dark:bg-[#0c0e17] dark:text-slate-200"
              placeholder={t("feedbackPlaceholder")}
            />
            <div className="mt-2 flex items-center gap-2">
              <button
                onClick={() => void submitCorrection()}
                disabled={correction.trim().length < 8}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-40"
              >
                {t("sendCorrection")}
              </button>
              <button
                onClick={() => setCorrectionOpen(false)}
                className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {t("cancel")}
              </button>
              <span className="text-[10px] text-slate-400">{t("privateMemoryNote")}</span>
            </div>
          </div>
        )}
        {correctionSaved && (
          <p className="mt-1 px-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
            {t("correctionSaved")}
          </p>
        )}
      </div>
    </div>
  );
}

function ImageCard({ url, prompt }: { url: string; prompt: string }) {
  const { t } = useApp();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  // data: URLs (صور معدّلة) ما كتقبلش &r=
  const src = attempt && !url.startsWith("data:") ? `${url}&r=${attempt}` : url;

  const downloadWatermarkedImage = async () => {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = src;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 1024;
      canvas.height = img.naturalHeight || 1024;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        window.open(src, "_blank");
        return;
      }
      ctx.drawImage(img, 0, 0);

      // Watermark dimensions - wide enough to completely cover any third-party watermark
      const pad = 16;
      const w = 280;
      const h = 46;
      const x = canvas.width - w - pad;
      const y = canvas.height - h - pad;

      // Draw dark glass rounded pill over any third-party watermark
      ctx.fillStyle = "rgba(7, 9, 19, 0.98)";
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Draw Nova AI mark text
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 17px 'Cairo', 'Segoe UI', Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("✦ Nova AI • STUDIO", x + w / 2, y + h / 2);

      const link = document.createElement("a");
      link.download = `nova-ai-${Date.now().toString(36)}.jpg`;
      link.href = canvas.toDataURL("image/jpeg", 0.95);
      link.click();
    } catch {
      window.open(src, "_blank");
    }
  };

  return (
    <div className="mt-2">
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 dark:border-white/10 bg-slate-100 dark:bg-[#0a0c14] shadow-sm">
        {state !== "ok" && (
          <div className="grid min-h-64 place-items-center p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {state === "loading" ? (
              <div className="flex flex-col items-center gap-3">
                <div className="flex gap-1.5">
                  <span className="dot" />
                  <span className="dot" />
                  <span className="dot" />
                </div>
                <span className="text-xs font-medium">{t("thinkingImage")}</span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <span className="text-xs">{t("errGeneric")}</span>
                <button
                  onClick={() => {
                    setState("loading");
                    setAttempt((a) => a + 1);
                  }}
                  className="rounded-xl bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  ↻ {t("retry")}
                </button>
              </div>
            )}
          </div>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={src}
          src={src}
          alt={prompt}
          onLoad={() => setState("ok")}
          onError={() => setState("error")}
          className={state === "ok" ? "block w-full max-h-[540px] object-contain rounded-2xl" : "hidden"}
        />

        {/* Permanent Branded Nova AI Watermark Covering Entire Third-Party Watermark Area */}
        {state === "ok" && (
          <div
            dir="ltr"
            className="absolute bottom-2 right-2 z-20 flex items-center justify-end gap-2 rounded-xl border border-white/20 bg-[#070913] px-4 py-1.5 shadow-2xl backdrop-blur-xl min-w-[280px] sm:min-w-[300px] pointer-events-none select-none"
          >
            <div className="flex items-center gap-1.5 ms-auto">
              <span className="text-violet-400 text-sm">✦</span>
              <span className="text-xs font-black tracking-wider text-white uppercase">Nova AI</span>
              <span className="rounded-md bg-gradient-to-r from-violet-600 to-cyan-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white uppercase tracking-wider">
                STUDIO
              </span>
            </div>
          </div>
        )}
      </div>
      {state === "ok" && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-sm">
            <span className="me-1 font-semibold text-violet-500 dark:text-violet-400">✨ بعد</span>
            {prompt}
          </p>
          <button
            type="button"
            onClick={downloadWatermarkedImage}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#121522] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-white/[0.05] transition shrink-0 cursor-pointer"
          >
            <span>⬇</span>
            <span>{t("imageOpen")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
