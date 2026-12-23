import type { MetadataRoute } from "next";

/**
 * manifest كيخلي الموقع يتثبّت كتطبيق حقيقي (standalone = بلا شريط عنوان).
 * بدّلهم فـ src/app/manifest.ts.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    screenshots: [
      { src: "/screenshots/screenshot-1.png", sizes: "1080x1920", type: "image/png", form_factor: "narrow", label: "الدردشة مع المصادر" },
      { src: "/screenshots/screenshot-2.png", sizes: "1080x1920", type: "image/png", form_factor: "narrow", label: "الإعدادات" }
    ],
    prefer_related_applications: false,
    name: "Nova AI — الذكاء الاصطناعي المتقدم",
    short_name: "Nova AI",
    description: "مساعد ذكي متعدد الخدمات: دردشة، كود، بحث، صور.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#0b0f19",
    theme_color: "#0b0f19",
    dir: "rtl",
    lang: "ar",
    categories: ["productivity", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "دردشة جديدة", url: "/tools/chat" },
      { name: "الإعدادات", url: "/settings" },
    ],
  };
}
