import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from '../db/client.ts';

type HouseholdRule = {
  payee_pattern: string;
  category: string;
  is_expense: boolean;
  amount_min?: number | null;
  amount_max?: number | null;
  day_min?: number | null;
  day_max?: number | null;
};

/**
 * Insert this household's rent, Veena, and loan rules.
 * Usage: node --env-file=.env --experimental-strip-types scripts/seed-household-rules.ts <family-uuid or invite code>
 * Reads fixtures/private/household-rules.json (git-ignored).
 */
const familyArg = process.argv[2];
if (!familyArg) {
  console.error('Usage: scripts/seed-household-rules.ts <family-uuid or invite code>');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'fixtures', 'private', 'household-rules.json');
const rules = JSON.parse(await readFile(file, 'utf8')) as HouseholdRule[];
const pool = createPool();
const client = await pool.connect();
try {
  await client.query('set search_path to pocketbook');
  const isUuid = /^[0-9a-f-]{36}$/i.test(familyArg);
  const family = await client.query(
    isUuid ? 'select id::text from families where id = $1' : 'select id::text from families where lower(invite_code) = lower($1)',
    [familyArg],
  );
  if (!family.rows[0]) throw new Error(`No family ${familyArg}`);
  const familyId = (family.rows[0] as { id: string }).id;
  for (const rule of rules) {
    await client.query(
      `insert into rules (family_id, payee_pattern, category, is_expense, amount_min, amount_max, day_min, day_max)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (family_id, payee_pattern, amount_min, amount_max, day_min, day_max) do update set
         category = excluded.category,
         is_expense = excluded.is_expense,
         amount_min = excluded.amount_min,
         amount_max = excluded.amount_max,
         day_min = excluded.day_min,
         day_max = excluded.day_max`,
      [
        familyId,
        rule.payee_pattern,
        rule.category,
        rule.is_expense,
        rule.amount_min ?? null,
        rule.amount_max ?? null,
        rule.day_min ?? null,
        rule.day_max ?? null,
      ],
    );
  }
  console.log(`Seeded ${rules.length} household rules for ${familyId}. Import each person's export again to apply them to existing rows.`);
} finally {
  client.release();
  await pool.end();
}
