import "server-only";
import { readdir, readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import pg from "pg";

// Read at call time so Docker/runtime DATABASE_URL is not baked in at image build.
function databaseUrl(): string {
  return process.env.DATABASE_URL?.trim() ?? "";
}
// The platform sets CURSOR_APP_ID wherever the app is published, and nowhere else.
function published(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}
// On globalThis, not in module variables: dev servers such as Next.js load this
// module more than once and reload it on edits, and each copy must share one database.
const cache = globalThis as unknown as { dbPool?: pg.Pool; dbLocal?: Promise<PGlite> };

// Return numeric/bigint columns as JS numbers like PGlite does; inventory values stay well within range.
pg.types.setTypeParser(1700, (v) => Number(v));
pg.types.setTypeParser(20, (v) => Number(v));

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const url = databaseUrl();
  if (url !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: url, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  // A build on the host can briefly run without DATABASE_URL, and the platform builds
  // it again, so only the published server refuses.
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published() && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return (await (await cache.dbLocal).query<T>(text, params)).rows;
}

export async function one<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await sql<T>(text, params);
  return rows[0] ?? null;
}

/** Runs fn inside a transaction; fn receives a query function bound to that transaction. */
export async function transaction<R>(
  fn: (q: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>) => Promise<R>,
): Promise<R> {
  const url = databaseUrl();
  if (url !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: url, max: 5 });
    const client = await cache.dbPool.connect();
    try {
      await client.query("begin");
      const result = await fn(async (text, params = []) => (await client.query(text, params)).rows);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  await sql("select 1");
  const db = await cache.dbLocal!;
  return db.transaction(async (tx) =>
    fn(async <T,>(text: string, params: unknown[] = []) =>
      (await tx.query<T>(text, params)).rows,
    ),
  );
}

async function startLocal(): Promise<PGlite> {
  // Two processes writing one PGlite folder corrupt it, and production builds run
  // several workers, so production builds and servers get a fresh in-memory database.
  const { PGlite } = await import("@electric-sql/pglite");
  const memory =
    process.env.NODE_ENV === "production" || process.env.STOCKROOM_PGLITE_MEMORY?.trim() === "1";
  const db = new PGlite(memory ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    // Close it so the next query's retry is the only PGlite open on the folder.
    await db.close().catch(() => undefined);
    throw error;
  }
}
