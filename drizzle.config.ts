import "dotenv/config";
import { defineConfig } from "drizzle-kit";

/**
 * لا تحط الـ DATABASE_URL في الملف (كان مكتوب hard-coded قبل).
 * كيتقرا من البيئة: محلياً من .env، وفـ Neon/Vercel من Environment Variables.
 */
const url = process.env.DATABASE_URL;

if (!url) {
  throw new Error("DATABASE_URL مطلوب: حطو فـ .env محلياً ولا فـ Vercel Environment Variables.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
