/**
 * visits.ts — عدّاد الزوار (بلا خدمة خارجية، بلا package، بلا cookies).
 *
 * علاش: باش نعرفو شحال من زائر فـ النهار (فريد + مشاهدات) بلا سقف 50k/شهر
 * و بلا ما نحفظو IP. كل زائر = hash(SALT + اليوم + IP + UA) ⇒ فريد فـ نفس النهار
 * و ما يمكنش نعرفو شكون هو، و ما كيتتبّعش عبر الأيام.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type VisitSource = "app" | "web";
export type Device = "mobile" | "tablet" | "desktop";

let ensured = false;

export async function ensureVisitsTable(): Promise<void> {
  if (ensured) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS nova_visits (
      id bigserial PRIMARY KEY,
      day date NOT NULL DEFAULT CURRENT_DATE,
      created_at timestamptz NOT NULL DEFAULT now(),
      visitor text NOT NULL,
      path text NOT NULL DEFAULT '/',
      country text,
      device text,
      source text NOT NULL DEFAULT 'web'
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS nova_visits_day_idx ON nova_visits (day)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS nova_visits_visitor_idx ON nova_visits (visitor)`);
  ensured = true;
}

/** بصمة الزائر: نفس الشخص فـ نفس النهار = نفس البصمة · ما كيتخزّنش الـIP. */
export function visitorFingerprint(ip: string, ua: string, day: string): string {
  const salt = process.env.STATS_SALT ?? "nova-visits-v1";
  return createHash("sha256").update(`${salt}|${day}|${ip}|${ua}`).digest("hex").slice(0, 32);
}

export function deviceFromUA(ua: string): Device {
  const u = ua.toLowerCase();
  if (/ipad|tablet|playbook|silk|kindle/.test(u)) return "tablet";
  if (/mobi|android|iphone|ipod/.test(u)) return "mobile";
  return "desktop";
}

export async function recordVisit(input: {
  visitor: string;
  path: string;
  country: string | null;
  device: Device;
  source: VisitSource;
  day: string; // YYYY-MM-DD (UTC)
}): Promise<void> {
  await ensureVisitsTable();
  await db.execute(sql`
    INSERT INTO nova_visits (day, visitor, path, country, device, source)
    VALUES (${input.day}::date, ${input.visitor}, ${input.path}, ${input.country}, ${input.device}, ${input.source})
  `);
}

type Raw = { rows?: Array<Record<string, unknown>> };

async function rows(query: ReturnType<typeof sql>): Promise<Array<Record<string, unknown>>> {
  const res = (await db.execute(query)) as unknown as Raw;
  return res.rows ?? [];
}

const n = (v: unknown): number => Number(v ?? 0);

export type DayRow = {
  day: string;
  visitors: number;
  views: number;
  appVisitors: number;
  appViews: number;
  webVisitors: number;
};

/** الأيام من الأحدث للأقدم. */
export async function dailyStats(days = 30): Promise<DayRow[]> {
  await ensureVisitsTable();
  const r = await rows(sql`
    SELECT to_char(day, 'YYYY-MM-DD') AS day,
           count(DISTINCT visitor) AS visitors,
           count(*) AS views,
           count(DISTINCT visitor) FILTER (WHERE source = 'app') AS app_visitors,
           count(*) FILTER (WHERE source = 'app') AS app_views,
           count(DISTINCT visitor) FILTER (WHERE source <> 'app') AS web_visitors
      FROM nova_visits
     WHERE day >= current_date - ${days - 1}::int
     GROUP BY day
     ORDER BY day DESC
  `);
  return r.map((x) => ({
    day: String(x.day),
    visitors: n(x.visitors),
    views: n(x.views),
    appVisitors: n(x.app_visitors),
    appViews: n(x.app_views),
    webVisitors: n(x.web_visitors),
  }));
}

export type Total = { visitors: number; views: number; appVisitors: number; webVisitors: number };

export async function totals(days: number): Promise<Total> {
  await ensureVisitsTable();
  const r = await rows(sql`
    SELECT count(DISTINCT visitor) AS visitors,
           count(*) AS views,
           count(DISTINCT visitor) FILTER (WHERE source = 'app') AS app_visitors,
           count(DISTINCT visitor) FILTER (WHERE source <> 'app') AS web_visitors
      FROM nova_visits
     WHERE day >= current_date - ${days - 1}::int
  `);
  const x = r[0] ?? {};
  return {
    visitors: n(x.visitors),
    views: n(x.views),
    appVisitors: n(x.app_visitors),
    webVisitors: n(x.web_visitors),
  };
}

export type Breakdown = { label: string; visitors: number; views: number };

export async function topCountries(days = 30, limit = 8): Promise<Breakdown[]> {
  await ensureVisitsTable();
  const r = await rows(sql`
    SELECT coalesce(country, '—') AS label,
           count(DISTINCT visitor) AS visitors,
           count(*) AS views
      FROM nova_visits
     WHERE day >= current_date - ${days - 1}::int
     GROUP BY 1
     ORDER BY views DESC
     LIMIT ${limit}::int
  `);
  return r.map((x) => ({ label: String(x.label), visitors: n(x.visitors), views: n(x.views) }));
}

export async function topDevices(days = 30): Promise<Breakdown[]> {
  await ensureVisitsTable();
  const r = await rows(sql`
    SELECT coalesce(device, '—') AS label,
           count(DISTINCT visitor) AS visitors,
           count(*) AS views
      FROM nova_visits
     WHERE day >= current_date - ${days - 1}::int
     GROUP BY 1
     ORDER BY views DESC
     LIMIT 5
  `);
  return r.map((x) => ({ label: String(x.label), visitors: n(x.visitors), views: n(x.views) }));
}

export async function topPaths(days = 30, limit = 8): Promise<Breakdown[]> {
  await ensureVisitsTable();
  const r = await rows(sql`
    SELECT path AS label,
           count(DISTINCT visitor) AS visitors,
           count(*) AS views
      FROM nova_visits
     WHERE day >= current_date - ${days - 1}::int
     GROUP BY 1
     ORDER BY views DESC
     LIMIT ${limit}::int
  `);
  return r.map((x) => ({ label: String(x.label), visitors: n(x.visitors), views: n(x.views) }));
}
