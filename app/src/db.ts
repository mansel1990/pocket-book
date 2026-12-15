import type { SQLiteDatabase } from 'expo-sqlite';

const initSql = `
create table if not exists cache (
  key text primary key,
  body text not null,
  saved_at text not null
);
create table if not exists prefs (
  key text primary key,
  value text not null
);
`;

export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(initSql);
}

export async function getPref(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('select value from prefs where key = ?', key);
  return row?.value ?? null;
}

export async function setPref(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    'insert into prefs (key, value) values (?, ?) on conflict(key) do update set value = excluded.value',
    key,
    value,
  );
}

export async function readCache<T>(db: SQLiteDatabase, key: string): Promise<T | null> {
  const row = await db.getFirstAsync<{ body: string }>('select body from cache where key = ?', key);
  if (!row) return null;
  return JSON.parse(row.body) as T;
}

export async function writeCache(db: SQLiteDatabase, key: string, body: unknown): Promise<void> {
  await db.runAsync(
    'insert into cache (key, body, saved_at) values (?, ?, ?) on conflict(key) do update set body = excluded.body, saved_at = excluded.saved_at',
    key,
    JSON.stringify(body),
    new Date().toISOString(),
  );
}

/**
 * Shows the last saved screen at once (onCached), then fetches fresh data.
 * A failed request keeps the last saved screen.
 */
export async function cached<T>(db: SQLiteDatabase, key: string, load: () => Promise<T>, onCached?: (saved: T) => void): Promise<T> {
  if (onCached) {
    const saved = await readCache<T>(db, key).catch(() => null);
    if (saved) onCached(saved);
  }
  try {
    const fresh = await load();
    await writeCache(db, key, fresh);
    return fresh;
  } catch (error) {
    const saved = await readCache<T>(db, key);
    if (saved) return saved;
    throw error;
  }
}
