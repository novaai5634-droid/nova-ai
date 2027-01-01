import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dailyStats, topCountries, topDevices, topPaths, totals } from "@/lib/visits";
import { getUsageStats } from "@/lib/usage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Nova AI — إحصائيات الزوار",
  robots: { index: false, follow: false },
};

const card: React.CSSProperties = {
  border: "1px solid #24304a",
  borderRadius: 14,
  padding: "14px 16px",
  background: "#111726",
  minWidth: 130,
};
const big: React.CSSProperties = { fontSize: 26, fontWeight: 800, color: "#e6edf7", lineHeight: 1.2 };
const small: React.CSSProperties = { fontSize: 12, color: "#8fa3c0", marginTop: 4 };
const th: React.CSSProperties = {
  textAlign: "start",
  fontSize: 12,
  color: "#8fa3c0",
  padding: "8px 10px",
  borderBottom: "1px solid #24304a",
  fontWeight: 600,
};
const td: React.CSSProperties = {
  fontSize: 13,
  color: "#dbe6f5",
  padding: "8px 10px",
  borderBottom: "1px solid #1a2338",
};
const wrap: React.CSSProperties = {
  maxWidth: 900,
  margin: "0 auto",
  padding: "28px 18px 60px",
  fontFamily: "system-ui, -apple-system, Segoe UI, Cairo, sans-serif",
};

function Setup() {
  return (
    <main style={wrap} dir="rtl">
      <h1 style={{ fontSize: 22, color: "#e6edf7", marginBottom: 8 }}>إحصائيات الزوار</h1>
      <div style={{ ...card, maxWidth: 620 }}>
        <p style={{ color: "#ffcf70", fontWeight: 700, marginBottom: 6 }}>خاصك تفعّل كلمة السر</p>
        <p style={{ color: "#b7c6dc", fontSize: 13, lineHeight: 1.8 }}>
          زيد المتغير <code style={{ color: "#8be9c4" }}>STATS_KEY</code> فـ Vercel → Settings →
          Environment Variables (Production) بقيمة من عندك، من بعد حلّ:
          <br />
          <code style={{ color: "#8be9c4" }}>/stats?key=القيمة</code>
        </p>
      </div>
    </main>
  );
}

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string; days?: string }>;
}) {
  const sp = await searchParams;
  const secret = process.env.STATS_KEY ?? "";
  if (!secret) return <Setup />;
  if ((sp.key ?? "") !== secret) notFound();

  const days = Math.min(Math.max(Number(sp.days ?? 30) || 30, 1), 365);
  const [rows, all, week, today, countries, devices, paths] = await Promise.all([
    dailyStats(Math.min(days, 30)),
    totals(days),
    totals(7),
    totals(1),
    topCountries(days),
    topDevices(days),
    topPaths(days),
  ]);

  const usage = await getUsageStats(days);
  const maxViews = Math.max(1, ...rows.map((r) => r.views));

  return (
    <main style={wrap} dir="rtl">
      <h1 style={{ fontSize: 22, color: "#e6edf7", marginBottom: 4 }}>إحصائيات الزوار</h1>
      <p style={{ fontSize: 12, color: "#8fa3c0", marginBottom: 18 }}>
        آخر {days} يوم · الزائر الفريد = بصمة hash(اليوم + IP + المتصفح) · بلا IP مخزّن · بلا cookies
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 22 }}>
        <div style={card}>
          <div style={small}>اليوم</div>
          <div style={big}>{today.visitors}</div>
          <div style={small}>{today.views} مشاهدة</div>
        </div>
        <div style={card}>
          <div style={small}>آخر 7 أيام</div>
          <div style={big}>{week.visitors}</div>
          <div style={small}>{week.views} مشاهدة</div>
        </div>
        <div style={card}>
          <div style={small}>آخر {days} يوم</div>
          <div style={big}>{all.visitors}</div>
          <div style={small}>{all.views} مشاهدة</div>
        </div>
        <div style={card}>
          <div style={small}>من التطبيق (APK)</div>
          <div style={big}>{all.appVisitors}</div>
          <div style={small}>{all.webVisitors} من الويب</div>
        </div>
      </div>

      {/* nova54: استهلاك التوكنات — منين كيتم الحرق بالضبط */}
      <h2 style={{ fontSize: 16, color: "#cbd9ea", margin: "0 0 8px" }}>التوكنات (تقديري)</h2>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
        <div style={card}>
          <div style={small}>طلبات فـ آخر {days} يوم</div>
          <div style={big}>{usage.total.requests}</div>
          <div style={small}>{usage.total.answered} بجواب</div>
        </div>
        <div style={card}>
          <div style={small}>جوابات من الكاش (0 توكن)</div>
          <div style={big}>{usage.total.cacheHits}</div>
          <div style={small}>
            {usage.total.requests > 0
              ? `${Math.round((usage.total.cacheHits / usage.total.requests) * 100)}% من الطلبات`
              : "—"}
          </div>
        </div>
        <div style={card}>
          <div style={small}>توكنات داخلة</div>
          <div style={big}>{usage.total.tokensIn.toLocaleString("en-US")}</div>
          <div style={small}>مدخلات (برومبت + تاريخ)</div>
        </div>
        <div style={card}>
          <div style={small}>توكنات خارجة</div>
          <div style={big}>{usage.total.tokensOut.toLocaleString("en-US")}</div>
          <div style={small}>جوابات الموديل</div>
        </div>
      </div>
      <div style={{ ...card, marginBottom: 26 }}>
        <div style={{ ...small, fontWeight: 700, color: "#cbd9ea", marginBottom: 8 }}>
          {usage.available ? "من الداتابيز (مشترك بين كل النسخ)" : "الداتابيز ماشي متوفرة — هاد الأرقام من نسخة وحدة"}
        </div>
        {usage.days.length === 0 ? (
          <div style={small}>مازال ما كاين حتى طلب مسجّل.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>النهار</th>
                  <th style={th}>طلبات</th>
                  <th style={th}>من الكاش</th>
                  <th style={th}>توكنات داخلة</th>
                  <th style={th}>خارجة</th>
                  <th style={th}>المجموع</th>
                </tr>
              </thead>
              <tbody>
                {usage.days.map((d) => (
                  <tr key={d.day}>
                    <td style={{ ...td, fontFamily: "ui-monospace, monospace" }}>{d.day}</td>
                    <td style={td}>{d.requests}</td>
                    <td style={td}>{d.cacheHits}</td>
                    <td style={td}>{d.tokensIn.toLocaleString("en-US")}</td>
                    <td style={td}>{d.tokensOut.toLocaleString("en-US")}</td>
                    <td style={{ ...td, fontWeight: 700 }}>{d.tokens.toLocaleString("en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ ...small, marginTop: 10, lineHeight: 1.8 }}>
          هاد النسخة (lambda حالياً): {usage.counters.requests} طلب · {usage.counters.cacheHits} من الكاش ·{" "}
          {usage.counters.providerCalls} نداء مزوّد · مراجعة ثانية: {usage.counters.reviewed} (تخطّينا{" "}
          {usage.counters.reviewSkipped}) · وقفنا {usage.counters.truncated} على السقف اليومي.
        </div>
      </div>

      <h2 style={{ fontSize: 16, color: "#cbd9ea", margin: "0 0 8px" }}>كل نهار</h2>
      <div style={{ overflowX: "auto", border: "1px solid #24304a", borderRadius: 14, marginBottom: 26 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", background: "#0e1421" }}>
          <thead>
            <tr>
              <th style={th}>النهار</th>
              <th style={th}>زوار فريدين</th>
              <th style={th}>مشاهدات</th>
              <th style={th}>من التطبيق</th>
              <th style={th}>من الويب</th>
              <th style={th}>الشكل</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td style={{ ...td, color: "#8fa3c0" }} colSpan={6}>
                  مازال ما كاين حتى زيارة مسجّلة — حلّ التطبيق ولا الموقع و غادي يبدا يعدّ.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.day}>
                  <td style={{ ...td, fontFamily: "ui-monospace, monospace" }}>{r.day}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{r.visitors}</td>
                  <td style={td}>{r.views}</td>
                  <td style={td}>{r.appVisitors}</td>
                  <td style={td}>{r.webVisitors}</td>
                  <td style={{ ...td, width: 160 }}>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 8,
                        background: "#233049",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: "100%",
                          width: `${Math.round((r.views / maxViews) * 100)}%`,
                          background: "linear-gradient(90deg,#6d8cff,#8be9c4)",
                        }}
                      />
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        {[
          { title: "البلد", data: countries },
          { title: "الجهاز", data: devices },
          { title: "الصفحة", data: paths },
        ].map((sec) => (
          <div key={sec.title} style={{ ...card, flex: "1 1 240px" }}>
            <div style={{ ...small, fontWeight: 700, color: "#cbd9ea", marginBottom: 8 }}>{sec.title}</div>
            {sec.data.length === 0 ? (
              <div style={small}>—</div>
            ) : (
              sec.data.map((d) => (
                <div
                  key={d.label}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    color: "#dbe6f5",
                    padding: "3px 0",
                  }}
                >
                  <span style={{ fontFamily: "ui-monospace, monospace" }}>{d.label}</span>
                  <span style={{ color: "#8fa3c0" }}>
                    {d.visitors} زائر · {d.views}
                  </span>
                </div>
              ))
            )}
          </div>
        ))}
      </div>

      <p style={{ fontSize: 11, color: "#5f7391", marginTop: 22 }}>
        مصدر ثاني للتأكيد: Vercel → Analytics (مبقى demo data حتى نفعّلوها).
      </p>
    </main>
  );
}
