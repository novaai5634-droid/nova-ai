"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "./AppProvider";
import { AuthScreen } from "./AuthScreen";
import { Composer } from "./Composer";
import { SunIcon, MoonIcon, LogOutIcon, PlusIcon } from "./Icons";
import { Home } from "./Home";
import ImageEditTool from "./ImageEditTool";
import { LogoMark } from "./Logo";
import { MessageRow } from "./MessageRow";
import { Sidebar } from "./Sidebar";
import { errorKey } from "@/lib/errors";
import { LOCALES, isLocale, serviceText, type Locale } from "@/lib/i18n";
import { AUTO, SERVICE_MAP } from "@/lib/services";
import type { Attachment, ChatResponse, HistoryItem, Me, Msg } from "@/lib/types";

function SidebarIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
    </svg>
  );
}

function CopyAllIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function LogoutIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

export default function ChatApp({ initialService = AUTO }: { initialService?: string }) {
  const { locale, theme, setLocale, setTheme } = useApp();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me")
      .then(async (res) => {
        if (!alive) return;
        if (!res.ok) {
          setMe(null);
          setPreferencesLoaded(true);
          return;
        }
        const data = (await res.json().catch(() => ({}))) as { user?: Me };
        if (data.user) {
          try {
            const legacyClientId = localStorage.getItem("nova_client_id");
            const claimKey = `nova_history_claimed_${data.user.id}`;
            if (legacyClientId && localStorage.getItem(claimKey) !== "1") {
              const claim = await fetch("/api/conversations/claim", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ clientId: legacyClientId }),
              });
              if (claim.ok) localStorage.setItem(claimKey, "1");
            }
          } catch {
            // Account sign-in must still work if migrating guest history fails.
          }
        }
        if (data.user && isLocale(data.user.locale)) setLocale(data.user.locale);
        if (data.user) setTheme(data.user.theme === "dark" ? "dark" : "light");
        setMe(data.user ?? null);
        setPreferencesLoaded(true);
      })
      .catch(() => {
        if (alive) {
          setMe(null);
          setPreferencesLoaded(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [setLocale, setTheme]);

  // Sync user preference changes to DB in background
  useEffect(() => {
    if (!me?.id || !preferencesLoaded) return;
    const timer = setTimeout(() => {
      fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, theme }),
      })
        .then((r) => r.json())
        .catch(() => null);
    }, 400);
    return () => clearTimeout(timer);
  }, [locale, theme, me?.id, preferencesLoaded]);

  if (me === undefined) {
    return (
      <div className="bg-aurora grid min-h-dvh place-items-center">
        <div className="animate-pulse flex flex-col items-center gap-3">
          <LogoMark size={56} />
          <span className="text-xs font-bold text-slate-400 tracking-widest uppercase">Nova AI 3.0</span>
        </div>
      </div>
    );
  }

  if (me === null) return <AuthScreen onAuth={setMe} />;

  // 🖼️ أداة تعديل الصور = شاشة مستقلة (ماشي شات)
  if (initialService === "edit") {
    return (
      <div className="bg-aurora min-h-dvh">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 pt-3">
          <a href="/" className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-violet-600 dark:text-slate-400">
            ← Nova AI
          </a>
          <span className="text-[11px] font-bold uppercase tracking-widest text-violet-500">IMAGE STUDIO</span>
        </div>
        <ImageEditTool />
      </div>
    );
  }

  return <Workspace key={initialService} me={me} initialService={initialService} onSignedOut={() => setMe(null)} />;
}

function Workspace({
  me,
  initialService,
  onSignedOut,
}: {
  me: Me;
  initialService: string;
  onSignedOut: () => void;
}) {
  const router = useRouter();
  const { t, locale, setLocale, theme, toggleTheme, responseStyle } = useApp();
  const startingService = SERVICE_MAP[initialService] ? initialService : AUTO;
  const [serviceId, setServiceId] = useState<string>(startingService);
  const [showHome, setShowHome] = useState(startingService === AUTO);
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [drawer, setDrawer] = useState(false); // Mobile drawer
  const [sidebarOpen, setSidebarOpen] = useState(true); // Desktop sidebar
  const [copiedChat, setCopiedChat] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortCtrlRef = useRef<AbortController | null>(null);
  const sendingRef = useRef(false);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/conversations");
      if (!res.ok) return;
      const data = (await res.json()) as { conversations?: HistoryItem[] };
      setHistory(data.conversations ?? []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(timer);
  }, [loading]);

  const service = serviceId === AUTO ? null : SERVICE_MAP[serviceId];
  const serviceName = serviceId === AUTO ? t("modeAuto") : serviceText(locale, serviceId).name;
  const suggestions = serviceText(locale, serviceId === AUTO ? "chat" : serviceId).suggestions;

  const resetTo = (id: string) => {
    setServiceId(id);
    setConvId(null);
    setMessages([]);
    setInput("");
    setShowHome(false);
    setDrawer(false);
  };

  const navigateToService = (id: string) => {
    if (SERVICE_MAP[id]) router.push(`/tools/${id}`);
  };

  const startPrompt = (id: string, prompt: string) => {
    setServiceId(id);
    setConvId(null);
    setMessages([]);
    setInput(prompt);
    setShowHome(false);
    setDrawer(false);
  };

  const openConversation = async (id: string) => {
    setDrawer(false);
    try {
      const res = await fetch(`/api/conversations/${id}`);
      if (res.status === 401) {
        onSignedOut();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        conversation: { id: string; service: string };
        messages: { id: string; role: string; content: string; meta: Msg["meta"] }[];
      };
      setServiceId(data.conversation.service);
      setConvId(data.conversation.id);
      setShowHome(false);
      setMessages(
        data.messages.map((m, index, all) => ({
          id: m.id,
          role: m.role === "user" ? "user" : "assistant",
          content: m.content,
          meta: m.meta ?? null,
          retryText:
            m.role === "assistant" && index > 0 && all[index - 1].role === "user"
              ? all[index - 1].content
              : undefined,
        })),
      );
    } catch {
      /* ignore */
    }
  };

  const deleteConversation = async (id: string) => {
    await fetch(`/api/conversations/${id}`, { method: "DELETE" }).catch(() => null);
    if (id === convId) {
      setConvId(null);
      setMessages([]);
      setShowHome(true);
    }
    void loadHistory();
  };

  const stopGeneration = () => {
    if (abortCtrlRef.current) {
      abortCtrlRef.current.abort();
      abortCtrlRef.current = null;
    }
    sendingRef.current = false;
    setLoading(false);
    setMessages((prev) =>
      prev
        .map((m) => (m.streaming ? { ...m, streaming: false, searching: false } : m))
        .filter((m) => !(m.role === "assistant" && !m.content.trim())),
    );
  };

  const send = async (raw?: string, attachments?: Attachment[]) => {
    const text = (raw ?? input).trim();
    if ((!text && (!attachments || attachments.length === 0)) || loading) return;
    // 🔒 قفل حقيقي: state «loading» كيتحدّث متأخر ⇒ ممكن جوج إرسالات فـ نفس اللحظة
    if (sendingRef.current) return;
    sendingRef.current = true;
    setInput("");
    setShowHome(false);
    const displayText =
      text || (attachments?.length ? attachments.map((a) => `📎 ${a.name}`).join("\n") : "");
    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: "user",
        content: displayText,
        meta: attachments?.length ? { attachments } : null,
      },
    ]);
    setElapsed(0);
    setLoading(true);

    const failWith = (msg: string) =>
      setMessages((prev) => {
        const revIdx = [...prev].reverse().findIndex((m) => m.streaming);
        if (revIdx === -1) {
          return [...prev, { id: `e-${Date.now()}`, role: "assistant", content: msg, error: true, retryText: text }];
        }
        const at = prev.length - 1 - revIdx;
        return prev.map((m, i) =>
          i === at ? { ...m, content: msg, error: true, streaming: false, searching: false, retryText: text } : m,
        );
      });

    const controller = new AbortController();
    abortCtrlRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: convId,
          service: serviceId,
          message:
            text ||
            (attachments?.length
              ? `حلل الملفات المرفقة: ${attachments.map((a) => a.name).join(", ")}`
              : ""),
          locale,
          options: { responseStyle },
          attachments,
          stream: true,
        }),
        signal: controller.signal,
      });
      if (res.status === 401) {
        onSignedOut();
        return;
      }

      // ---------- بثّ تدريجي: النص كيبان كيما كيتولّد ----------
      const isStream = (res.headers.get("content-type") || "").includes("text/event-stream");
      if (isStream && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const tempId = `s-${Date.now()}`;
        let buf = "";
        let acc = "";
        let doneMeta: Msg["meta"] = null;
        let failCode: string | null = null;
        let finished = false;

        setMessages((prev) => [...prev, { id: tempId, role: "assistant", content: "", streaming: true }]);

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const blocks = buf.split("\n\n");
          buf = blocks.pop() ?? "";
          for (const block of blocks) {
            const lines = block.split("\n");
            const ev = (lines.find((l) => l.startsWith("event:")) ?? "event: message").slice(6).trim();
            const dataLine = lines.find((l) => l.startsWith("data:"));
            if (!dataLine) continue;
            let payload: Record<string, unknown> = {};
            try {
              payload = JSON.parse(dataLine.slice(5).trim()) as Record<string, unknown>;
            } catch {
              continue;
            }
            if (ev === "meta") {
              const cid = payload.conversationId;
              if (typeof cid === "string") setConvId(cid);
            } else if (ev === "searching") {
              setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, searching: true } : m)));
            } else if (ev === "delta") {
              const piece = payload.t;
              if (typeof piece === "string" && piece) {
                acc += piece;
                const snapshot = acc;
                setMessages((prev) =>
                  prev.map((m) => (m.id === tempId ? { ...m, content: snapshot, searching: false } : m)),
                );
              }
            } else if (ev === "done") {
              const finalContent = typeof payload.content === "string" ? payload.content : acc;
              doneMeta = (payload.meta ?? null) as Msg["meta"];
              const finalId = typeof payload.assistantId === "string" ? payload.assistantId : tempId;
              finished = true;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempId
                    ? { ...m, id: finalId, content: finalContent, meta: doneMeta, streaming: false, searching: false }
                    : m,
                ),
              );
            } else if (ev === "error") {
              failCode = typeof payload.errorCode === "string" ? payload.errorCode : "failed";
            }
          }
        }

        if (failCode) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId
                ? { ...m, content: t(errorKey(failCode as string)), error: true, streaming: false, retryText: text }
                : m,
            ),
          );
        } else if (!finished) {
          // الاتصال تقطع قبل done: إلا كان شي نص كنخليوه، إلا لا كنبدلوه برسالة خطأ
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== tempId) return m;
              if (m.content.trim()) return { ...m, streaming: false, searching: false };
              return {
                ...m,
                content: t(errorKey("failed")),
                error: true,
                streaming: false,
                searching: false,
                retryText: text,
              };
            }),
          );
        }
        return;
      }

      const data = (await res.json().catch(() => ({}))) as ChatResponse;
      if (data.conversationId) setConvId(data.conversationId);
      if (!res.ok || !data.assistant) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: t(errorKey(data.errorCode)),
            error: true,
            retryText: text,
          },
        ]);
      } else {
        const assistant = data.assistant;
        setMessages((prev) => [
          ...prev,
          {
            id: assistant.id,
            role: "assistant",
            content: assistant.content,
            meta: assistant.meta,
            retryText: assistant.retryText ?? text,
          },
        ]);
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        // ⛔️ إيقاف: نمسحو أي فقاعة فارغة و نوقفو الـ streaming — بلا رسالة زايدة
        setMessages((prev) =>
          prev
            .map((m) => (m.streaming ? { ...m, streaming: false, searching: false } : m))
            .filter((m) => !(m.role === "assistant" && !m.content.trim())),
        );
      } else {
        failWith(t("errNetwork"));
      }
    } finally {
      abortCtrlRef.current = null;
      sendingRef.current = false;
      setLoading(false);
      void loadHistory();
    }
  };

  const copyFullConversation = async () => {
    if (messages.length === 0) return;
    const text = messages
      .map((m) => `[${m.role === "user" ? "User" : "Nova AI"}]:\n${m.content}`)
      .join("\n\n---\n\n");
    await navigator.clipboard.writeText(text);
    setCopiedChat(true);
    setTimeout(() => setCopiedChat(false), 2000);
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    onSignedOut();
  };

  const loadingText =
    serviceId === "search"
      ? t("thinkingSearch")
      : serviceId === "image"
        ? t("thinkingImage")
        : serviceId === "code"
          ? t("thinkingCode")
          : t("thinking");

  return (
    <div className="bg-aurora flex h-dvh overflow-hidden">
      {/* Mobile Drawer Backdrop */}
      {drawer && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-md lg:hidden animate-in fade-in duration-200"
          onClick={() => setDrawer(false)}
        />
      )}

      {/* Main Sidebar (Desktop Collapsible & Mobile Drawer) */}
      <div className={`${sidebarOpen ? "block" : "hidden lg:hidden"}`}>
        <Sidebar
          me={me}
          serviceId={serviceId}
          convId={convId}
          history={history}
          open={drawer}
        onClose={() => setDrawer(false)}
        onHome={() => {
          router.push("/");
        }}
        onNewChat={() => resetTo(serviceId)}
        onPick={navigateToService}
          onOpen={openConversation}
          onDelete={deleteConversation}
          onLogout={logout}
        />
      </div>

      <main className="flex min-w-0 flex-1 flex-col">
        {/* ========================================================= */}
        {/* Universal Master Navbar (Visible on Desktop & Mobile)     */}
        {/* ========================================================= */}
        <header className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.06] bg-white/90 dark:bg-[#0c0e17]/90 px-3 py-2 backdrop-blur-2xl z-20">
          {/* Start: Sidebar Toggle + Brand Logo */}
          <div className="flex items-center gap-2 md:gap-3">
            {/* Mobile Drawer Toggle Button */}
            <button
              onClick={() => setDrawer(true)}
              aria-label={t("services")}
              title="فتح القائمة والمحادثات"
              className="lg:hidden grid h-9 w-9 place-items-center rounded-xl border border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] active:scale-95 transition cursor-pointer"
            >
              <SidebarIcon className="w-4 h-4" />
            </button>

            {/* Desktop Sidebar Toggle Button */}
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="تبديل الشريط الجانبي"
              title="إظهار/إخفاء السجل والأدوات"
              className="hidden lg:grid h-9 w-9 place-items-center rounded-xl border border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
            >
              <SidebarIcon className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                setShowHome(true);
                setConvId(null);
                setMessages([]);
              }}
              className="flex items-center gap-2 hover:opacity-85 transition cursor-pointer"
            >
              <LogoMark size={28} />
              <span className="font-extrabold text-sm text-slate-900 dark:text-white hidden sm:inline">
                Nova <span className="bg-gradient-to-r from-violet-500 to-cyan-400 bg-clip-text text-transparent">AI</span>
              </span>
            </button>

            <span className="h-4 w-px bg-slate-200 dark:bg-white/10 hidden md:inline" />

            {/* Active Mode/Engine Pill */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-xs font-semibold text-violet-600 dark:text-violet-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="leading-none text-xs">{service?.icon ?? "✦"}</span>
              <span className="truncate max-w-[120px] sm:max-w-none">{serviceName}</span>
            </div>
          </div>

          {/* End: Language Switcher + Theme Toggle + New Chat + User Profile */}
          <div className="flex items-center gap-2">
            {/* Quick Language Selector Dropdown (ALWAYS VISIBLE!) */}
            <div className="relative">
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value as Locale)}
                aria-label={t("language")}
                title="تغيير لغة الواجهة"
                className="h-9 rounded-xl border border-slate-200/70 dark:border-white/10 bg-white dark:bg-[#111420] ps-2 pe-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-violet-500 cursor-pointer"
              >
                {LOCALES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Theme Switcher Button */}
            <button
              onClick={toggleTheme}
              title={t("theme")}
              aria-label={t("theme")}
              className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200/70 dark:border-white/10 bg-white dark:bg-[#111420] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] active:scale-95 transition cursor-pointer"
            >
              {theme === "dark" ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
            </button>

            <a
              href="/settings"
              title={t("settingsTitle")}
              aria-label={t("settingsTitle")}
              className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200/70 dark:border-white/10 bg-white dark:bg-[#111420] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] active:scale-95 transition cursor-pointer"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="m19.4 15 .1.1a1.7 1.7 0 1 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 1 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 1 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 1 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 1 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" />
              </svg>
            </a>

            {/* Quick New Chat Action */}
            <button
              onClick={() => resetTo(serviceId)}
              className="hidden sm:flex items-center gap-1 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:brightness-110 active:scale-95 transition cursor-pointer"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              <span>{t("newChat")}</span>
            </button>

            {/* User Avatar */}
            <span
              title={me.email}
              className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-violet-600 to-cyan-500 text-xs font-extrabold text-white ring-1 ring-white/20 shadow-2xs select-none"
            >
              {me.name.trim().charAt(0).toUpperCase() || "N"}
            </span>

            {/* Quick Logout Button in Top Bar */}
            <button
              onClick={logout}
              title={t("logout")}
              aria-label={t("logout")}
              className="flex h-9 items-center gap-1.5 rounded-xl border border-rose-200/70 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20 px-2.5 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 active:scale-95 transition cursor-pointer"
            >
              <LogOutIcon className="h-4 w-4" />
              <span className="hidden md:inline">{t("logout")}</span>
            </button>
          </div>
        </header>

        {/* Content Body */}
        {showHome ? (
          <Home onPick={navigateToService} onPickPrompt={startPrompt} onOpen={openConversation} history={history}>
            <Composer
              value={input}
              onChange={setInput}
              onSubmit={(atts) => void send(undefined, atts)}
              loading={loading}
              serviceId={serviceId}
              onServiceChange={setServiceId}
            />
          </Home>
        ) : (
          <>
            {/* Conversation Subheader Actions */}
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] bg-white/50 dark:bg-[#0c0e17]/50 px-5 py-2.5 backdrop-blur-xl">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-800 dark:text-slate-200">{serviceName}</span>
                <span>•</span>
                <span>{messages.length} رسائل</span>
              </div>

              <div className="flex items-center gap-2">
                {/* Copy full conversation button */}
                <button
                  onClick={copyFullConversation}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition cursor-pointer"
                  title="نسخ المحادثة كاملة"
                >
                  <CopyAllIcon className="w-3.5 h-3.5" />
                  <span>{copiedChat ? "تم النسخ ✓" : "نسخ المحادثة"}</span>
                </button>

                <button
                  onClick={() => resetTo(serviceId)}
                  className="rounded-xl border border-slate-200/80 dark:border-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition cursor-pointer"
                >
                  + {t("newChat")}
                </button>
              </div>
            </div>

            {/* Conversation Messages Container */}
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 md:py-8">
                {messages.length === 0 && (
                  <div className="fade-up pt-6 text-center">
                    <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-violet-500/10 border border-violet-500/20 text-2xl shadow-sm mb-3">
                      {service?.icon ?? "✦"}
                    </div>
                    <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">{serviceName}</h2>
                    <p className="mt-1 text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
                      {service ? serviceText(locale, service.id).tagline : t("modeAutoDesc")}
                    </p>

                    <div className="mx-auto mt-6 grid max-w-lg gap-2 text-start">
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          onClick={() => void send(s)}
                          className="glass-card glow-hover rounded-xl p-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages
                  .filter((m) => !(m.streaming && !m.content.trim()))
                  .filter((m, i, arr) => {
                    // منع جوج أجوبة متطابقة متتاليين (كان كيبان «زوج» فـ الشاشة)
                    if (i === 0 || m.role !== "assistant") return true;
                    const prev = arr[i - 1]!;
                    return !(
                      prev.role === "assistant" &&
                      m.content.trim().length > 0 &&
                      prev.content.trim() === m.content.trim()
                    );
                  })
                  .map((m) => (
                    <MessageRow key={m.id} m={m} onRetry={(text) => void send(text)} />
                  ))}

                {/* Animated Loading Typing State with Stop Button */}
                {loading && !messages.some((m) => m.streaming && m.content.trim()) && (
                  <div className="fade-up flex items-start gap-3">
                    <div className="mt-1 shrink-0">
                      <div className="p-1 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08]">
                        <LogoMark size={24} />
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0f121e]/85 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 shadow-xs flex-1 max-w-md">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="dot" />
                          <span className="dot" />
                          <span className="dot" />
                          <span className="ms-1 font-semibold">{loadingText}</span>
                          <span className="text-[10px] text-slate-400 font-mono">({elapsed}s)</span>
                        </div>

                        {/* Stop Generation Button */}
                        <button
                          onClick={stopGeneration}
                          className="rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-100 transition"
                        >
                          إيقاف ◼
                        </button>
                      </div>
                      {elapsed > 8 && (
                        <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                          {t("slowFree")}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Floating Composer in Conversation */}
            <div className="border-t border-slate-200/60 dark:border-white/[0.05] bg-white/80 dark:bg-[#08090e]/80 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-2xl">
              <div className="mx-auto w-full max-w-3xl">
                <Composer
                  value={input}
                  onChange={setInput}
                  onSubmit={(atts) => void send(undefined, atts)}
                  loading={loading}
                  serviceId={serviceId}
                  onServiceChange={setServiceId}
                />
                <p className="mt-2 text-center text-[10px] font-medium text-slate-400 dark:text-slate-500">
                  {t("disclaimer")}
                </p>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
