import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

type DB = NodePgDatabase<Record<string, never>>;

const globalForDb = globalThis as typeof globalThis & {
  __novaPool?: Pool;
  __novaDb?: DB;
};

export function getPool(): Pool {
  if (!globalForDb.__novaPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required");
    globalForDb.__novaPool = new Pool({ connectionString: url, max: 5 });
  }
  return globalForDb.__novaPool;
}

function real(): DB {
  if (!globalForDb.__novaDb) globalForDb.__novaDb = drizzle(getPool());
  return globalForDb.__novaDb;
}

export const db: DB = new Proxy({} as DB, {
  get(_target, prop, receiver) {
    const instance = real();
    const value = Reflect.get(instance as object, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
