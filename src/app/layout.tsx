import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import Script from "next/script";
import "./globals.css";
import { AppProvider, type ResponseStyle, type Theme } from "@/components/AppProvider";
import { ServiceWorker } from "@/components/ServiceWorker";
import { PageView } from "@/components/PageView";
import { DEFAULT_LOCALE, getDict, isLocale, type Locale } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Nova AI — الذكاء الاصطناعي المتقدم",
  description: "المساعد الذكي الخارق: محادثة متطورة، بحث مباشر مع مصادر، كتابة وتصحيح كود، وتوليد صور فورية بدقة عالية.",
  applicationName: "Nova AI",
  appleWebApp: { capable: true, title: "Nova AI", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0b10" },
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const cookieLocale = jar.get("nova_locale")?.value;
  const locale: Locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const cookieTheme = jar.get("nova_theme")?.value;
  // Default to dark for that professional high-tech AI aesthetic
  const theme: Theme = cookieTheme === "light" ? "light" : "dark";
  const cookieResponseStyle = jar.get("nova_response_style")?.value;
  const responseStyle: ResponseStyle =
    cookieResponseStyle === "concise" || cookieResponseStyle === "detailed" ? cookieResponseStyle : "balanced";
  const dict = getDict(locale);

  return (
    <html
      lang={locale}
      dir={dict.dir}
      className={theme === "dark" ? "dark" : undefined}
      suppressHydrationWarning
    >
      <head>
        {/* Google Fonts are optional; system fallbacks keep the app usable if the font CDN is blocked. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800;900&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh bg-slate-100 text-slate-900 antialiased dark:bg-[#0a0b10] dark:text-slate-100 selection:bg-violet-500/20 selection:text-violet-400"><script dangerouslySetInnerHTML={{ __html: "if('serviceWorker' in navigator){addEventListener('load',function(){navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(function(){})})}" }} />
        <AppProvider initialLocale={locale} initialTheme={theme} initialResponseStyle={responseStyle}>
          <ServiceWorker />
          <PageView />
          {children}
          {/* Vercel Web Analytics — سكريبت مباشر، بلا package زايد. كيخدم غير إلا فعّلتيه من الداشبورد. */}
          <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
        </AppProvider>
      </body>
    </html>
  );
}
