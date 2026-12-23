"use client";

import { Children, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

function langExt(lang: string): string {
  const map: Record<string, string> = {
    javascript: "js",
    js: "js",
    typescript: "ts",
    ts: "ts",
    python: "py",
    py: "py",
    html: "html",
    css: "css",
    json: "json",
    sql: "sql",
    bash: "sh",
    shell: "sh",
    sh: "sh",
    c: "c",
    cpp: "cpp",
    rust: "rs",
    rs: "rs",
    go: "go",
    markdown: "md",
    md: "md",
    php: "php",
    java: "java",
  };
  return map[lang.toLowerCase()] || "txt";
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const child = Children.toArray(children)[0];
  let lang = "";
  let text = "";
  if (isValidElement(child)) {
    const el = child as ReactElement<{ className?: string; children?: ReactNode }>;
    lang = /language-([\w-]+)/.exec(el.props.className ?? "")?.[1] ?? "";
    text = String(el.props.children ?? "").replace(/\n$/, "");
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const download = () => {
    const ext = langExt(lang);
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `code-${Date.now().toString(36)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div dir="ltr" className="my-3 overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-[#0d1017] shadow-md">
      <div className="flex items-center justify-between border-b border-slate-800 bg-[#141824] px-3.5 py-1.5 text-xs text-slate-400">
        <span className="font-mono font-semibold text-slate-300">{lang || "code"}</span>
        <div className="flex items-center gap-1">
          <button
            onClick={download}
            title="تحميل كملف"
            className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition hover:bg-slate-800 hover:text-slate-200 text-slate-400 cursor-pointer"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>تحميل</span>
          </button>
          <button
            onClick={copy}
            className="rounded-lg px-2 py-0.5 text-[11px] font-medium transition hover:bg-slate-800 hover:text-white text-slate-300 cursor-pointer"
          >
            {copied ? "✓ تم النسخ" : "نسخ"}
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-4 text-[13px] leading-6 text-slate-100 font-mono">
        <code>{text}</code>
      </pre>
    </div>
  );
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="md" dir="auto">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
