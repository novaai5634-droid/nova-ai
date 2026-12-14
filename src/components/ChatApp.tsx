"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LogoFull, LogoMark } from "./Logo";
import { Markdown } from "./Markdown";
import { SERVICES, SERVICE_MAP, type Service } from "@/lib/services";

type Source = { title: string; url: string; snippet: string };
type Meta = { sources?: Source[]; image?: { url: string; prompt: string }; mode?: string } | null;
type Msg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: Meta;
  error?: boolean;
  retryText?: string;
};
type HistoryItem = { id: string; service: string; title: string };

const defaultsFor = (s: Service) =>
  Object.fromEntries((s.options ?? []).map((g) => [g.key, g.choices[0].id])) as Record<string, string>;

function makeClientId() {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const LOADING_TEXT: Record<string, string> = {
  search: "كنقلب فالويب...",
  image: "كنجهز الصورة...",
  code: "كنكتب الكود...",
  food: "كنطيب ليك الجواب...",
};

export default function ChatApp() {
  const clientId = useRef("");
  const [ready, setReady] = useState(false);
  const [service, setService] = useState<Service | null>(null);
  const [options, setOptions] = useState<Record<string, string>>({});
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const api = useCallback((path: string, init: RequestInit = {}) => {
    return fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", "x-client-id": clientId.current, ...(init.headers ?? {}) },
    });
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await api("/api/conversations");
      const data = (await res.json()) as { conversations: HistoryItem[] };
      setHistory(data.conversations ?? []);
    } catch {
      /* ignore */
    }
  }, [api]);

  useEffect(() => {
    let id = localStorage.getItem("nova_client_id");
    if (!id) {
      id = makeClientId();
      localStorage.setItem("nova_client_id", id);
    }
    clientId.current = id;
    setReady(true);
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (!loading) return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [loading]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 180) + "px";
  }, [input]);

  const openService = (s: Service | null) => {
    setService(s);
    setOptions(s ? defaultsFor(s) : {});
    setConvId(null);
    setMessages([]);
    setInput("");
    setMenuOpen(false);
  };

  const openConversation = async (id: string) => {
    setMenuOpen(false);
    try {
      const res = await api(`/api/conversations/${id}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        conversation: { id: string; service: string };
        messages: { id: string; role: string; content: string; meta: Meta }[];
      };
      const s = SERVICE_MAP[data.conversation.service] ?? SERVICES[0];
      setService(s);
      setOptions(defaultsFor(s));
      setConvId(data.conversation.id);
      setMessages(
        data.messages.map((m) => ({
          id: m.id,
          role: m.role === "user" ? "user" : "assistant",
          content: m.content,
          meta: m.meta,
        })),
      );
    } catch {
      /* ignore */
    }
  };

  const removeConversation = async (id: string) => {
    await api(`/api/conversations/${id}`, { method: "DELETE" }).catch(() => null);
    if (id === convId) openService(null);
    loadHistory();
  };

  const send = async (raw: string, svc: Service | null = service, convOverride: string | null | undefined = undefined) => {
    const text = raw.trim();
    if (!svc || !text || loading) return;
    const currentConv = convOverride === undefined ? convId : convOverride;
    setMessages((m) => [...m, { id: `u-${Date.now()}`, role: "user", content: text }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({ conversationId: currentConv, service: svc.id, message: text, options }),
      });
      const data = (await res.json()) as {
        error?: string;
        conversationId?: string;
        assistant?: { id: string; content: string; meta: Meta };
      };
      if (data.conversationId) setConvId(data.conversationId);
      if (!res.ok || !data.assistant) {
        setMessages((m) => [
          ...m,
          { id: `e-${Date.now()}`, role: "assistant", content: data.error ?? "وقع خطأ، عاود حاول", error: true, retryText: text },
        ]);
      } else {
        const a = data.assistant;
        setMessages((m) => [...m, { id: a.id, role: "assistant", content: a.content, meta: a.meta }]);
      }
    } catch {
      setMessages((m) => [
        ...m,
        { id: `e-${Date.now()}`, role: "assistant", content: "ما قدرناش نتصلو بالسيرفر، تأكد من الإنترنت", error: true, retryText: text },
      ]);
    } finally {
      setLoading(false);
      loadHistory();
    }
  };

  const startWith = (s: Service, text: string) => {
    setService(s);
    setOptions(defaultsFor(s));
    setConvId(null);
    setMessages([]);
    setMenuOpen(false);
    // options state is set asynchronously, so send with defaults explicitly
    void sendWith(s, text);
  };

  const sendWith = async (s: Service, text: string) => {
    // same as send but uses the service defaults immediately
    setOptions(defaultsFor(s));
    await send(text, s, null);
  };

  const isHome = service === null;

  return (
    <div className="bg-aurora flex h-dvh overflow-hidden">
      {/* mobile overlay */}
      {menuOpen && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setMenuOpen(false)} />}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 right-0 z-40 flex w-72 flex-col border-l border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          menuOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <button onClick={() => openService(null)} className="px-4 pb-3 pt-5 text-start">
          <LogoFull />
        </button>

        <div className="px-3">
          <button
            onClick={() => openService(service ?? SERVICES[0])}
            className="w-full rounded-xl bg-gradient-to-l from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-900/20 transition hover:brightness-110"
          >
            + محادثة جديدة
          </button>
        </div>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <div className="mb-1 px-2 text-xs font-semibold text-slate-500">الخدمات</div>
          <div className="space-y-0.5">
            {SERVICES.map((s) => (
              <button
                key={s.id}
                onClick={() => openService(s)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                  service?.id === s.id ? "bg-sky-100 text-sky-700 font-semibold" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <span className="text-lg">{s.icon}</span>
                <span>{s.name}</span>
              </button>
            ))}
          </div>

          <div className="mb-1 mt-5 px-2 text-xs font-semibold text-slate-500">السجل</div>
          {history.length === 0 && <p className="px-2 text-xs text-slate-600">ما كاين حتى محادثة بعد</p>}
          <div className="space-y-0.5">
            {history.map((h) => (
              <div
                key={h.id}
                className={`group flex items-center rounded-lg ${convId === h.id ? "bg-slate-100" : "hover:bg-slate-100"}`}
              >
                <button
                  onClick={() => openConversation(h.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-start text-sm text-slate-600"
                >
                  <span>{SERVICE_MAP[h.service]?.icon ?? "💬"}</span>
                  <span className="truncate">{h.title}</span>
                </button>
                <button
                  onClick={() => removeConversation(h.id)}
                  title="حذف"
                  className="px-2 text-slate-500 hover:text-rose-400 lg:opacity-0 lg:group-hover:opacity-100"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 lg:hidden">
          <button onClick={() => setMenuOpen(true)} className="rounded-lg bg-slate-100 px-3 py-1.5 text-lg" aria-label="القائمة">
            ☰
          </button>
          <LogoMark size={30} />
          <div className="font-bold">{service ? `${service.icon} ${service.name}` : "Nova AI"}</div>
        </header>

        {isHome ? (
          <Home ready={ready} onPick={openService} onAsk={(t) => startWith(SERVICES[0], t)} />
        ) : (
          <>
            <div className="hidden items-center gap-3 border-b border-slate-200 px-6 py-3 lg:flex">
              <span className={`grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br text-xl ${service.gradient}`}>
                {service.icon}
              </span>
              <div>
                <div className="font-bold">{service.name}</div>
                <div className="text-xs text-slate-500">{service.tagline}</div>
              </div>
            </div>

            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
                {messages.length === 0 && (
                  <div className="fade-up pt-6 text-center">
                    <div
                      className={`mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br text-3xl shadow-xl ${service.gradient}`}
                    >
                      {service.icon}
                    </div>
                    <h2 className="mt-4 text-2xl font-extrabold">{service.name}</h2>
                    <p className="mt-1 text-slate-500">{service.tagline}</p>
                    <div className="mx-auto mt-6 grid max-w-xl gap-2">
                      {service.suggestions.map((s) => (
                        <button
                          key={s}
                          onClick={() => send(s)}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-start text-sm text-slate-700 transition hover:border-sky-400/60 hover:bg-slate-50"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m) => (
                  <MessageRow key={m.id} m={m} onRetry={(t) => send(t)} />
                ))}

                {loading && (
                  <div className="fade-up flex items-start gap-3">
                    <div className="mt-1 shrink-0">
                      <LogoMark size={30} />
                    </div>
                    <div className="rounded-2xl rounded-tr-sm border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                      <div className="flex items-center gap-2">
                        <span className="dot" />
                        <span className="dot" />
                        <span className="dot" />
                        <span className="ms-2">{LOADING_TEXT[service.id] ?? "كنفكر..."}</span>
                      </div>
                      {elapsed > 8 && (
                        <p className="mt-2 text-xs text-slate-500">
                          الخدمة المجانية كتحتاج شوية صبر ({elapsed}ث)... الطلبات كتجي وحدة بوحدة.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Composer */}
            <div className="border-t border-slate-200 bg-white/90 px-4 pb-4 pt-3 backdrop-blur">
              <div className="mx-auto w-full max-w-3xl">
                {service.options && (
                  <div className="mb-3 space-y-2">
                    {service.options.map((g) => (
                      <div key={g.key} className="flex items-center gap-2 overflow-x-auto pb-1">
                        <span className="shrink-0 text-xs text-slate-500">{g.label}:</span>
                        {g.choices.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => setOptions((o) => ({ ...o, [g.key]: c.id }))}
                            className={`shrink-0 rounded-full border px-3 py-1 text-xs transition ${
                              options[g.key] === c.id
                                ? "border-sky-500 bg-sky-500/15 text-sky-700"
                                : "border-slate-200 text-slate-500 hover:bg-slate-100"
                            }`}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-white p-2 focus-within:border-sky-500/60">
                  <textarea
                    ref={taRef}
                    value={input}
                    rows={1}
                    dir="auto"
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        send(input);
                      }
                    }}
                    placeholder={service.placeholder}
                    className="max-h-44 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] text-slate-900 outline-none placeholder:text-slate-500"
                  />
                  <button
                    onClick={() => send(input)}
                    disabled={loading || !input.trim()}
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white transition disabled:opacity-40 ${service.gradient}`}
                    aria-label="إرسال"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="-scale-x-100">
                      <path d="M3.4 20.4 21 12 3.4 3.6 3.3 10l12 2-12 2z" />
                    </svg>
                  </button>
                </div>
                <p className="mt-2 text-center text-[11px] text-slate-600">
                  Enter للإرسال • Shift+Enter لسطر جديد • الذكاء الاصطناعي ممكن يغلط، تأكد من المعلومات المهمة
                </p>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Home({ ready, onPick, onAsk }: { ready: boolean; onPick: (s: Service) => void; onAsk: (t: string) => void }) {
  const [q, setQ] = useState("");
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl px-5 py-10 lg:py-16">
        <div className="fade-up text-center">
          <div className="mx-auto w-fit drop-shadow-[0_10px_40px_rgba(14,165,233,0.5)]">
            <LogoMark size={92} />
          </div>
          <h1 className="mt-6 text-4xl font-black tracking-tight sm:text-5xl">
            Nova{" "}
            <span className="bg-gradient-to-l from-sky-500 via-cyan-400 to-blue-500 bg-clip-text text-transparent">AI</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-slate-500 sm:text-lg">
            الشنطة اللي فيها كلشي: طبخ، برمجة، بحث، كتابة، ترجمة، صور والمزيد — بالدارجة وبكل اللغات.
          </p>

          <form
            className="mx-auto mt-8 flex max-w-2xl items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 focus-within:border-sky-500/60"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim() && ready) onAsk(q);
            }}
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="سولني أي حاجة وبدا دابا..."
              className="flex-1 bg-transparent px-3 py-2.5 text-[15px] outline-none placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={!q.trim() || !ready}
              className="rounded-xl bg-gradient-to-l from-blue-600 to-cyan-500 px-5 py-2.5 text-sm font-bold disabled:opacity-40"
            >
              ابدأ
            </button>
          </form>
        </div>

        <div className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {SERVICES.map((s, i) => (
            <button
              key={s.id}
              onClick={() => onPick(s)}
              style={{ animationDelay: `${i * 40}ms` }}
              className="fade-up group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 text-start transition hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50"
            >
              <span className={`grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br text-2xl shadow-lg ${s.gradient}`}>
                {s.icon}
              </span>
              <div className="mt-3 font-bold">{s.name}</div>
              <div className="mt-1 text-xs leading-5 text-slate-500">{s.tagline}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function MessageRow({ m, onRetry }: { m: Msg; onRetry: (t: string) => void }) {
  const [copied, setCopied] = useState(false);

  if (m.role === "user") {
    return (
      <div className="fade-up flex justify-start">
        <div
          dir="auto"
          className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-gradient-to-br from-blue-600 to-cyan-500 px-4 py-2.5 text-[15px] leading-7 text-white shadow-lg shadow-cyan-900/20"
        >
          {m.content}
        </div>
      </div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(m.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="fade-up flex items-start gap-3">
      <div className="mt-1 shrink-0">
        <LogoMark size={30} />
      </div>
      <div className="min-w-0 flex-1">
        <div
          className={`rounded-2xl rounded-tr-sm border px-4 py-3 ${
            m.error ? "border-rose-500/40 bg-rose-50 text-rose-700" : "border-slate-200 bg-white"
          }`}
        >
          {m.error ? <p className="text-sm">⚠️ {m.content}</p> : <Markdown>{m.content}</Markdown>}

          {m.meta?.image && <ImageCard url={m.meta.image.url} prompt={m.meta.image.prompt} />}

          {m.meta?.sources && m.meta.sources.length > 0 && (
            <div className="mt-4 border-t border-slate-200 pt-3">
              <div className="mb-2 text-xs font-semibold text-slate-500">المصادر</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {m.meta.sources.map((s, i) => (
                  <a
                    key={s.url}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="flex gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 transition hover:border-emerald-400/50"
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-emerald-500/20 text-xs font-bold text-emerald-300">
                      {i + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-1 text-xs font-semibold text-slate-700">{s.title}</span>
                      <span className="block truncate text-[11px] text-slate-500" dir="ltr">
                        {hostOf(s.url)}
                      </span>
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-1 flex gap-3 px-1 text-xs text-slate-500">
          {m.error && m.retryText ? (
            <button onClick={() => onRetry(m.retryText!)} className="hover:text-slate-900">
              ↻ عاود المحاولة
            </button>
          ) : (
            <button onClick={copy} className="hover:text-slate-900">
              {copied ? "✓ تنسخ" : "نسخ"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ImageCard({ url, prompt }: { url: string; prompt: string }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const src = attempt ? `${url}&r=${attempt}` : url;

  return (
    <div className="mt-3">
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        {state !== "ok" && (
          <div className="grid min-h-64 place-items-center p-6 text-center text-sm text-slate-500">
            {state === "loading" ? (
              <div className="flex flex-col items-center gap-3">
                <div className="flex gap-1.5">
                  <span className="dot" />
                  <span className="dot" />
                  <span className="dot" />
                </div>
                كنخلق الصورة، ممكن تاخد 10-30 ثانية...
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <span>ما قدرناش نحملو الصورة.</span>
                <button
                  onClick={() => {
                    setState("loading");
                    setAttempt((a) => a + 1);
                  }}
                  className="rounded-lg bg-slate-100 px-3 py-1.5 text-slate-700 hover:bg-slate-200"
                >
                  ↻ عاود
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
          className={state === "ok" ? "block w-full" : "hidden"}
        />
      </div>
      {state === "ok" && (
        <a
          href={src}
          target="_blank"
          rel="noreferrer noopener"
          download="nova-ai.jpg"
          className="mt-2 inline-block rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-200"
        >
          ⬇ فتح / تحميل الصورة
        </a>
      )}
    </div>
  );
}
