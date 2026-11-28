import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
export type DB = {
  query: (sql: string, args?: any[]) => Promise<{ rows: any[] }>;
};

const globalDB = globalThis as unknown as {
  sokoniDB?: Promise<DB>;
  sokoniTransaction?: Promise<void>;
};
export async function db(): Promise<DB> {
  if (!globalDB.sokoniDB)
    globalDB.sokoniDB = (async () => {
      let conn: DB;
      if (process.env.DATABASE_URL)
        conn = new Pool({ connectionString: process.env.DATABASE_URL });
      else {
        if (process.env.VERCEL)
          throw new Error(
            "Hosted database is not configured. Set DATABASE_URL to a persistent PostgreSQL database.",
          );
        const dir = process.env.DATA_DIR || ".data";
        if (dir !== ":memory:") mkdirSync(dir, { recursive: true });
        conn = new PGlite(
          dir === ":memory:"
            ? undefined
            : path.resolve(/* turbopackIgnore: true */ dir),
        );
      }
      const init = conn instanceof Pool ? await conn.connect() : conn;
      try {
      await init.query("BEGIN");
      if (conn instanceof Pool)
        await init.query("SELECT pg_advisory_xact_lock(73420911)");
      for (const statement of readFileSync(
        path.join(process.cwd(), "lib/schema.sql"),
        "utf8",
      )
        .split(";")
        .filter((s) => s.trim()))
        await init.query(statement);
      const rows = [
        ["trial", "Free Trial", 15, 0, 2],
        ["quick", "Quick Browsing", 60, 1000, 3],
        ["standard", "Standard", 180, 2000, 5],
        ["daily", "Daily", 1440, 5000, 5],
        ["weekly", "Weekly", 10080, 25000, 8],
        ["monthly", "Monthly", 43200, 80000, 10],
      ];
      for (const p of rows)
        await init.query(
          "INSERT INTO packages(id,name,minutes,price_minor,download) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
          p,
        );
      if (process.env.ADMIN_BOOTSTRAP_EMAIL && process.env.ADMIN_BOOTSTRAP_HASH) {
        if (!/^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(process.env.ADMIN_BOOTSTRAP_HASH))
          throw new Error("Invalid administrator bootstrap hash");
        await init.query(
          "INSERT INTO admins(id,email,password_hash) VALUES('initial-owner',$1,$2) ON CONFLICT DO NOTHING",
          [process.env.ADMIN_BOOTSTRAP_EMAIL.toLowerCase(), process.env.ADMIN_BOOTSTRAP_HASH],
        );
      }
      await init.query("COMMIT");
      } catch (error) {
        await init.query("ROLLBACK");
        throw error;
      } finally {
        if ("release" in init) (init as any).release();
      }
      return conn;
    })();
  return globalDB.sokoniDB;
}
export async function tx<T>(fn: (d: DB) => Promise<T>): Promise<T> {
  const prev = globalDB.sokoniTransaction || Promise.resolve();
  let release!: () => void;
  globalDB.sokoniTransaction = new Promise((r) => (release = r));
  await prev;
  let client: DB & { release?: () => void };
  try {
    const base = await db();
    client = base instanceof Pool ? await base.connect() : base;
  } catch (e) {
    release();
    throw e;
  }
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    if ("release" in client) (client as any).release();
    release();
  }
}
export async function rows(sql: string, args: any[] = []) {
  return (await (await db()).query(sql, args)).rows;
}
