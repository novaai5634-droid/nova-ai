import type { NextConfig } from "next";

/**
 * رؤوس أمان أساسية. المفاتيح كاملة فالسيرفر، وهاد الرؤوس كتمنع
 * clickjacking / sniffing / تسريب Referrer، وكتخفي إصدار Next.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // مكتبات PDF/AI كتقرا من node_modules وقت التشغيل — بلا bundling (pdfjs كيتكسّر ملي كيتجمّع)
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas"],
  // ملفات pdfjs الضرورية (خرائط الحروف العربية cmaps + الخطوط القياسية) خاصها تكون فـ الـ lambda
  outputFileTracingIncludes: {
    "/api/extract": [
      "./node_modules/pdfjs-dist/cmaps/**/*",
      "./node_modules/pdfjs-dist/standard_fonts/**/*",
    ],
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // API: ما تتكاشاش
      {
        source: "/api/(.*)",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
    ];
  },
};

export default nextConfig;
