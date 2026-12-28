"use client";

import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { serviceText } from "@/lib/i18n";
import { AUTO, SERVICES, SERVICE_MAP } from "@/lib/services";
import type { Attachment } from "@/lib/types";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (attachments?: Attachment[]) => void;
  loading: boolean;
  serviceId: string;
  onServiceChange: (id: string) => void;
};

function Chevron({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SparklesIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" />
    </svg>
  );
}

function SendIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function PaperclipIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  );
}

/** كتقرا الصورة و كتصغّرها (1024px, JPEG) باش تتصيفط للتعديل بلا ما تعمّر النت */
async function imageToDataUrl(file: File, max = 1024): Promise<string> {
  const raw = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result ?? ""));
    fr.onerror = () => reject(new Error("read failed"));
    fr.readAsDataURL(file);
  });
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode failed"));
      el.src = raw;
    });
    const scale = Math.min(1, max / Math.max(img.width || max, img.height || max));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((img.width || max) * scale));
    canvas.height = Math.max(1, Math.round((img.height || max) * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return raw;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    return raw;
  }
}

/** ملف ⇒ base64 (بلا المقدمة data:...) */
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      const r = String(fr.result ?? "");
      resolve(r.includes(",") ? r.slice(r.indexOf(",") + 1) : r);
    };
    fr.onerror = () => reject(new Error("read failed"));
    fr.readAsDataURL(file);
  });
}

const CHUNK_BYTES = 2_500_000;   // 2.5MB فـ كل طلب (تحت سقف Vercel)
const MAX_FILE_BYTES = 50_000_000; // 50MB

/** شريحة من الملف ⇒ base64 (بلا data:) */
async function sliceToBase64(file: File, start: number, end: number): Promise<string> {
  const buf = await file.slice(start, end).arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/** كيبني محتوى المرفق من جواب /api/extract */
function contentFromExtract(file: File, j: { text?: string; kind?: string; pages?: number; chars?: number; note?: string; errorCode?: string }): string {
  if (j.text && j.text.length > 5) {
    const meta = `${j.kind ?? "ملف"}${j.pages ? ` · ${j.pages} صفحة` : ""}${j.chars ? ` · ${j.chars} حرف` : ""}`;
    return `[مستند: ${file.name} · ${meta}]${j.note ? ` (${j.note})` : ""}\n${j.text}`;
  }
  if (j.errorCode === "no_text") {
    return `[ملف: ${file.name}] ما لقيناش نص فيه (${j.note ?? "ممكن تصاور ماسحة"}). قول للمستخدم يلصق النص ولا يصوّر الصفحات.`;
  }
  return `[ملف: ${file.name}] ما قدرناش نقراوه (${j.errorCode ?? "خطأ"}). ما تخترعش المحتوى — اطلب من المستخدم يلصق النص.`;
}

/** ملف كبير: كنقطّعوه لـ2.5MB و كنصيفطو جزء بجزء */
async function extractBigFile(file: File, onProgress?: (pct: number) => void): Promise<Attachment> {
  const id = (crypto.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  const total = Math.ceil(file.size / CHUNK_BYTES);
  for (let i = 0; i < total; i++) {
    const part = await sliceToBase64(file, i * CHUNK_BYTES, Math.min((i + 1) * CHUNK_BYTES, file.size));
    const res = await fetch("/api/upload-chunk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uploadId: id, idx: i, data: part }),
    });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; errorCode?: string };
    if (!j.ok) throw new Error(j.errorCode ?? "chunk_failed");
    onProgress?.(Math.round(((i + 1) / total) * 100));
  }
  const res = await fetch("/api/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, uploadId: id }),
  });
  const j = (await res.json().catch(() => ({}))) as Parameters<typeof contentFromExtract>[1];
  return {
    name: file.name,
    size: file.size,
    type: file.type,
    content: contentFromExtract(file, j).slice(0, 200_000),
  };
}

async function extractFile(file: File): Promise<Attachment> {
  const isImage = file.type.startsWith("image/");
  let content = "";
  if (isImage) {
    // 📷 كنصيفطو صورة حقيقية (base64 مصغّرة) باش نقدر نعدّلوها
    content = await imageToDataUrl(file);
  } else {
    // 📄 أي صيغة (PDF · DOCX · PPTX · XLSX · CSV · ZIP · RTF …) ⇒ استخراج على السيرفر
    try {
      const b64 = await fileToBase64(file);
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, data: b64 }),
      });
      const j = (await res.json().catch(() => ({}))) as {
        text?: string;
        kind?: string;
        pages?: number;
        chars?: number;
        note?: string;
        errorCode?: string;
      };
      content = contentFromExtract(file, j);
    } catch {
      try {
        content = await file.text();
      } catch {
        content = `[ملف: ${file.name}] فشل الاستخراج.`;
      }
    }
  }

  return {
    name: file.name,
    size: file.size,
    type: file.type,
    content: content.startsWith("data:image/") ? content : content.slice(0, 200_000),
  };
}

export function Composer({ value, onChange, onSubmit, loading, serviceId, onServiceChange }: Props) {
  const { t, locale } = useApp();
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submitLockRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [readingFile, setReadingFile] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
  }, [value]);

  const active = serviceId === AUTO ? null : SERVICE_MAP[serviceId];
  const activeLabel = serviceId === AUTO ? t("modeAuto") : serviceText(locale, serviceId).name;
  const activeIcon = active?.icon ?? "✦";
  const placeholder = serviceId === AUTO ? t("placeholderAsk") : serviceText(locale, serviceId).placeholder;

  const core = SERVICES.filter((s) => s.core);
  const extra = SERVICES.filter((s) => !s.core);

  const pick = (id: string) => {
    onServiceChange(id);
    setOpen(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setReadingFile(true);
    setUploadPct(null);
    setAttachError(null);
    const problems: string[] = [];
    try {
      const added: Attachment[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        // 📱 الهواتف كتعطي type خاوي بزاف من المرات ⇒ كنعرفو النوع من الامتداد
        if (!file.type) {
          const ext = (file.name.split(".").pop() ?? "").toLowerCase();
          const guess: Record<string, string> = {
            pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
            webp: "image/webp", gif: "image/gif", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            txt: "text/plain", csv: "text/csv", md: "text/markdown",
          };
          if (guess[ext]) Object.defineProperty(file, "type", { value: guess[ext] });
        }
        // ⛔ السقف ديال السيرفر 18MB — نقولوها قبل ما نبعثو
        if (file.size > MAX_FILE_BYTES) {
          problems.push(`${file.name}: كبير بزاف (${Math.round(file.size / 1_000_000)}MB، السقف 50MB)`);
          continue;
        }
        try {
          if (file.size > CHUNK_BYTES && !file.type.startsWith("image/")) {
            added.push(await extractBigFile(file, (pct) => setUploadPct(pct)));
          } else {
            added.push(await extractFile(file));
          }
        } catch {
          problems.push(`${file.name}: ما قدرناش نقراوه`);
        }
      }
      if (added.length) setAttachments((prev) => [...prev, ...added].slice(0, 5));
      if (problems.length) setAttachError(problems.join(" · "));
    } finally {
      setReadingFile(false);
      setUploadPct(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeAttachment = (idx: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const submitForm = () => {
    if (submitLockRef.current) return; // منع Enter + كليك فنفس اللحظة
    if (loading || (!value.trim() && attachments.length === 0)) return;
    submitLockRef.current = true;
    onSubmit(attachments);
    setAttachments([]);
    window.setTimeout(() => {
      submitLockRef.current = false;
    }, 500);
  };

  return (
    <div className="relative rounded-2xl md:rounded-3xl border border-slate-200/90 dark:border-white/[0.09] bg-white/90 dark:bg-[#0f121e]/85 p-2.5 md:p-3 shadow-xl shadow-slate-900/5 dark:shadow-2xl dark:shadow-black/60 backdrop-blur-xl transition-all duration-200 focus-within:border-violet-500/70 focus-within:ring-2 focus-within:ring-violet-500/20">
      {/* Hidden file input */}
      {/* 📎 input: مخبّي بـ (opacity/1px) ماشي display:none — حيت الهواتف كترفض تفتح display:none */}
      <input
        id="nova-file-input"
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0"
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* مؤشر القراءة (كيبان حتى بلا مرفقات) */}
      {readingFile && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border border-violet-500/20 bg-violet-500/5 px-2.5 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300">
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
          {uploadPct !== null ? `جارٍ رفع الملف… ${uploadPct}%` : "جارٍ قراءة الملف…"}
        </div>
      )}
      {attachError && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          <span>⚠️</span>
          <span className="flex-1">{attachError}</span>
          <button type="button" onClick={() => setAttachError(null)} className="cursor-pointer opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      {/* Attached Files Chips Bar */}
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1.5 pt-0.5">
          {attachments.map((att, idx) => (
            <div
              key={att.name + idx}
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300 animate-in fade-in"
            >
              <span>📄</span>
              <span className="truncate max-w-[160px]">{att.name}</span>
              <span className="text-[10px] opacity-60">({Math.round(att.size / 1024)} KB)</span>
              <button
                type="button"
                onClick={() => removeAttachment(idx)}
                className="ms-1 text-slate-400 hover:text-rose-500 transition cursor-pointer"
                title="إزالة الملف"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Top Input Textarea */}
      <textarea
        ref={taRef}
        value={value}
        rows={1}
        dir="auto"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submitForm();
          }
        }}
        placeholder={placeholder}
        className="w-full max-h-48 min-h-[50px] resize-none bg-transparent px-2.5 py-1 text-[15px] md:text-[16px] leading-relaxed text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 font-normal"
      />

      {/* Bottom Action Bar */}
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-white/[0.06] pt-2 px-1">
        {/* Left side: Mode Selector Pill & Attachment Button */}
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition shadow-xs cursor-pointer"
              aria-haspopup="listbox"
              aria-expanded={open}
            >
              <span className="text-violet-500 dark:text-violet-400 text-sm leading-none flex items-center">
                {serviceId === AUTO ? <SparklesIcon className="w-3.5 h-3.5" /> : activeIcon}
              </span>
              <span>{activeLabel}</span>
              <Chevron className="w-3 h-3 text-slate-400 dark:text-slate-500" />
            </button>

            {/* Mode Dropdown Menu */}
            {open && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
                <div className="absolute bottom-full start-0 z-50 mb-2 w-72 overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#121522]/95 p-2 shadow-2xl backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {t("mode")}
                  </div>

                  {/* Auto Route Mode */}
                  <button
                    type="button"
                    onClick={() => pick(AUTO)}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-start transition cursor-pointer ${
                      serviceId === AUTO
                        ? "bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-200 font-medium"
                        : "hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 text-white text-xs shadow-xs">
                      ✦
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold leading-tight">{t("modeAuto")}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        {t("modeAutoDesc")}
                      </div>
                    </div>
                    {serviceId === AUTO && <span className="text-violet-500 font-bold text-xs">✓</span>}
                  </button>

                  <div className="my-1.5 h-px bg-slate-100 dark:bg-white/[0.06]" />

                  {/* Core Modes */}
                  <div className="space-y-0.5">
                    {core.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => pick(s.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-start text-xs transition cursor-pointer ${
                          serviceId === s.id
                            ? "bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-200 font-semibold"
                            : "hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        <span className="text-sm leading-none">{s.icon}</span>
                        <span className="flex-1 font-medium">{serviceText(locale, s.id).name}</span>
                        {serviceId === s.id && <span className="text-violet-500 font-bold">✓</span>}
                      </button>
                    ))}
                  </div>

                  <div className="px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-t border-slate-100 dark:border-white/[0.06] mt-1.5">
                    {t("more")}
                  </div>

                  <div className="space-y-0.5 max-h-36 overflow-y-auto">
                    {extra.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => pick(s.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-start text-xs transition cursor-pointer ${
                          serviceId === s.id
                            ? "bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-200 font-semibold"
                            : "hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        <span className="text-sm leading-none">{s.icon}</span>
                        <span className="flex-1 font-medium">{serviceText(locale, s.id).name}</span>
                        {serviceId === s.id && <span className="text-violet-500 font-bold">✓</span>}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Paperclip File Upload Button — label أصلية (أوثق من click() فـ الهواتف) */}
          <label
            htmlFor="nova-file-input"
            role="button"
            tabIndex={0}
            title="إرفاق ملف أو صورة أو مستند"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
            }}
            className="flex items-center gap-1 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.04] p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-violet-500 transition cursor-pointer shadow-xs"
          >
            <PaperclipIcon className="w-4 h-4" />
          </label>
        </div>

        {/* Right side: hint & submit */}
        <div className="flex items-center gap-2.5">
          <span className="hidden sm:inline-block text-[11px] font-medium text-slate-400 dark:text-slate-500 select-none">
            {t("enterSend")}
          </span>

          <button
            type="button"
            onClick={submitForm}
            disabled={loading || (!value.trim() && attachments.length === 0)}
            className="group relative flex h-9 w-9 md:h-10 md:w-10 shrink-0 items-center justify-center rounded-xl md:rounded-2xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 text-white shadow-md shadow-indigo-500/25 transition-all duration-200 hover:shadow-indigo-500/40 hover:scale-105 active:scale-95 disabled:opacity-30 disabled:pointer-events-none disabled:shadow-none cursor-pointer"
            aria-label={t("send")}
          >
            {loading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <span className="rtl:rotate-180 transition-transform">
                <SendIcon className="w-4 h-4" />
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
