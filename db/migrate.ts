import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PoolClient } from '@neondatabase/serverless';
import { createPool } from './client.ts';

const SCHEMA = 'pocketbook';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Split on semicolons, but not inside quotes, comments or $$ bodies. */
export function splitSql(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let i = 0;
  let dollar: string | null = null;
  while (i < sql.length) {
    if (dollar) {
      if (sql.startsWith(dollar, i)) {
        current += dollar;
        i += dollar.length;
        dollar = null;
      } else {
        current += sql[i];
        i += 1;
      }
      continue;
    }
    const tag = sql[i] === '$' ? /^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i)) : null;
    if (tag) {
      dollar = tag[0];
      current += dollar;
      i += dollar.length;
      continue;
    }
    if (sql[i] === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      const comment = sql.slice(i, end === -1 ? sql.length : end);
      current += comment;
      i += comment.length;
      continue;
    }
    if (sql[i] === "'") {
      let end = i + 1;
      while (end < sql.length) {
        if (sql[end] === "'" && sql[end + 1] === "'") { end += 2; continue; }
        if (sql[end] === "'") { end += 1; break; }
        end += 1;
      }
      current += sql.slice(i, end);
      i = end;
      continue;
    }
    if (sql[i] === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
      i += 1;
      continue;
    }
    current += sql[i];
    i += 1;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

async function outsideSnapshot(client: PoolClient): Promise<string> {
  const result = await client.query(
    `select n.nspname, c.relname, c.relkind
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', $1)
     order by 1, 2, 3`,
    [SCHEMA],
  );
  return JSON.stringify(result.rows);
}

async function main(): Promise<void> {
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const before = await outsideSnapshot(client);
    await client.query(`create schema if not exists ${SCHEMA}`);
    await client.query(`set local search_path to ${SCHEMA}`);
    await client.query(`
      create table if not exists ${SCHEMA}.schema_migrations (
        filename text primary key,
        applied_at timestamptz not null default now()
      )
    `);
    const dir = path.join(root, 'db', 'migrations');
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    for (const filename of files) {
      const seen = await client.query(`select 1 from ${SCHEMA}.schema_migrations where filename = $1`, [filename]);
      if ((seen.rowCount ?? 0) > 0) {
        console.log(`skip ${filename}`);
        continue;
      }
      const sql = await readFile(path.join(dir, filename), 'utf8');
      for (const statement of splitSql(sql)) await client.query(statement);
      await client.query(`insert into ${SCHEMA}.schema_migrations (filename) values ($1)`, [filename]);
      console.log(`applied ${filename}`);
    }
    if (before !== (await outsideSnapshot(client))) {
      throw new Error(`migration changed an object outside the ${SCHEMA} schema`);
    }
    await client.query('COMMIT');
    console.log(`${SCHEMA} schema is ready`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
