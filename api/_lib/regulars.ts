import type { PoolClient } from './db.js';
import { allowsPayeeRule } from '../../shared/payeeRule.js';
import { detectRegulars, type RegularRow } from '../../shared/regulars.js';

export async function recomputeRegulars(client: PoolClient, familyId: string): Promise<void> {
  const result = await client.query(
    `select id::text, payee, payee_norm, amount::float8 as amount, category,
            to_char(occurred_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day,
            to_char(occurred_at at time zone 'Asia/Kolkata', 'YYYY-MM') as month
     from transactions
     where family_id = $1 and is_expense`,
    [familyId],
  );
  const rows: RegularRow[] = (result.rows as { id: string; payee: string; payee_norm: string; amount: number; category: string; day: string; month: string }[]).map((row) => ({
    id: row.id,
    payee: row.payee,
    payeeNorm: row.payee_norm,
    amount: Number(row.amount),
    category: row.category,
    day: row.day,
    month: row.month,
  }));
  const found = detectRegulars(rows);
  await client.query('delete from regulars where family_id = $1', [familyId]);
  if (found.length) {
    await client.query(
      `insert into regulars (family_id, payee_norm, amount, every_months, category)
       select $1, * from unnest($2::text[], $3::numeric[], $4::int[], $5::text[])`,
      [
        familyId,
        found.map((item) => item.payeeNorm),
        found.map((item) => item.amount),
        found.map((item) => item.everyMonths),
        found.map((item) => item.category),
      ],
    );
  }
}

export async function savePayeeRule(
  client: PoolClient,
  input: { familyId: string; userId: string; payeeNorm: string; category: string; isExpense: boolean; exceptId?: string },
): Promise<void> {
  if (!allowsPayeeRule(input.payeeNorm)) return;
  await client.query(
    `insert into rules (family_id, payee_pattern, category, is_expense, created_by)
     values ($1, $2, $3, $4, $5)
     on conflict (family_id, payee_pattern, amount_min, amount_max, day_min, day_max)
     do update set category = excluded.category, is_expense = excluded.is_expense, created_by = excluded.created_by`,
    [input.familyId, input.payeeNorm, input.category, input.isExpense, input.userId],
  );
  await client.query(
    `update transactions
     set category = $3, is_expense = $4, updated_at = now()
     where family_id = $1 and payee_norm = $2 and edited_by_user = false and id <> $5`,
    [input.familyId, input.payeeNorm, input.category, input.isExpense, input.exceptId ?? '00000000-0000-0000-0000-000000000000'],
  );
}
