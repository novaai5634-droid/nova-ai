"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type State = "loading" | "guest" | "ready" | "deleting" | "done";

export default function DeleteDataPage() {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => setState(res.ok ? "ready" : "guest"))
      .catch(() => setState("guest"));
  }, []);

  const removeAccount = async () => {
    if (!window.confirm("سيتم حذف حسابك وكل محادثاتك نهائياً ولا يمكن التراجع. متأكد؟")) return;
    setState("deleting");
    setError("");
    try {
      const res = await fetch("/api/auth/account", { method: "DELETE" });
      if (res.ok) setState("done");
      else {
        setError("وقع خطأ. عاود المحاولة.");
        setState("ready");
      }
    } catch {
      setError("تعذّر الاتصال بالخادم.");
      setState("ready");
    }
  };

  return (
    <main className="bg-aurora min-h-dvh px-5 py-10">
      <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200/80 bg-white/90 p-6 shadow-xl sm:p-10 dark:border-slate-800 dark:bg-slate-900/80">
        <Link href="/" className="text-sm text-sky-600 hover:underline dark:text-sky-400">
          ← Nova AI
        </Link>

        <h1 className="mt-4 text-3xl font-black text-slate-900 dark:text-white">حذف البيانات</h1>
        <p className="mt-1 text-xs text-slate-400">Data Deletion</p>

        <div dir="rtl" className="mt-6 space-y-4 text-[15px] leading-8 text-slate-700 dark:text-slate-300">
          <p>
            من هنا تقدر تحذف حسابك وكل بياناتك نهائياً: البريد والاسم، الحسابات المرتبطة (Google / GitHub /
            Facebook)، وكل المحادثات والرسائل والصور المولّدة.
          </p>

          {state === "loading" && <p className="text-slate-400">جارٍ التحقق…</p>}

          {state === "guest" && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <p>ما مسجلش دخول. سجّل الدخول باش تقدر تحذف بياناتك:</p>
              <Link
                href="/"
                className="mt-3 inline-block rounded-xl bg-gradient-to-l from-indigo-600 to-cyan-500 px-4 py-2 text-sm font-bold text-white"
              >
                الذهاب إلى تسجيل الدخول
              </Link>
            </div>
          )}

          {state === "ready" && (
            <>
              <button
                onClick={removeAccount}
                className="rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700"
              >
                احذف حسابي وكل بياناتي نهائياً
              </button>
              {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
            </>
          )}

          {state === "deleting" && <p>جارٍ الحذف…</p>}

          {state === "done" && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-300">
              ✅ تم حذف حسابك وجميع بياناتك نهائياً.
            </div>
          )}

          <p className="text-sm text-slate-500 dark:text-slate-400">
            الحذف فوري ونهائي، وكيمسح حتى نسخ المحادثات من قاعدة البيانات. إلا كان عندك حساب مرتبط بـ Facebook،
            الحذف من هنا كيمسح البيانات حتى من تطبيقنا عند Meta.
          </p>
        </div>

        <hr className="my-8 border-slate-200 dark:border-slate-800" />

        <div dir="ltr" className="space-y-3 text-sm leading-7 text-slate-600 dark:text-slate-400">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Data Deletion</h2>
          <p>
            You can permanently delete your account and all your data: email and name, linked accounts (Google / GitHub /
            Facebook), and all conversations, messages and generated images.
          </p>
          <p>
            Deletion is immediate and permanent. If you signed in with Facebook, deleting your account here also removes
            your data from our app on Meta&apos;s platform.
          </p>
          <p>Log in and use the red button above to delete your data.</p>
        </div>
      </div>
    </main>
  );
}
