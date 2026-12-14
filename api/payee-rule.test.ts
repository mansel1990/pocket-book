import { afterAll, describe, expect, it } from 'vitest';
import password from './auth/password.ts';
import transaction from './transactions/[id].ts';
import { withTransaction } from './_lib/db.ts';

type Payload = { status: number; body: Record<string, unknown> };

function call(handler: (req: never, res: never) => Promise<void>, input: { method: string; url: string; body?: unknown; token?: string }): Promise<Payload> {
  const req = {
    method: input.method,
    url: input.url,
    headers: input.token ? { authorization: `Bearer ${input.token}` } : {},
    body: input.body,
  };
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      setHeader() {},
      end(text: string) {
        resolve({ status: res.statusCode, body: text ? JSON.parse(text) as Record<string, unknown> : {} });
      },
    };
    handler(req as never, res as never).catch(reject);
  });
}

const stamp = Date.now().toString(36);
const username = `pbrule-${stamp}`;

type RuleRow = {
  payee_pattern: string;
  category: string;
  is_expense: boolean;
  amount_min: string | null;
  amount_max: string | null;
  day_min: number | null;
  day_max: number | null;
};

describe('payee rules', () => {
  afterAll(async () => {
    if (!process.env.DATABASE_URL) return;
    await withTransaction(async (client) => {
      await client.query("delete from families where name = 'Pocketbook payee rule test'");
      await client.query('delete from users where username = $1', [username]);
    });
  });

  it('recategorising a ₹500 UPI FUNDS TRANSFER with apply_to_payee leaves the Rent rule unchanged', async () => {
    if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) return;
    const created = await call(password as never, {
      method: 'POST',
      url: '/api/auth/password',
      body: { mode: 'signup', username, password: 'secret1', name: 'Ada', bank_name: 'Ada Lovelace', family_name: 'Pocketbook payee rule test' },
    });
    expect(created.status).toBe(200);
    const token = created.body.jwt as string;
    const familyId = (created.body.family as { id: string }).id;
    const userId = (created.body.user as { id: string }).id;
    const ids = await withTransaction(async (client) => {
      await client.query(
        `insert into rules (family_id, payee_pattern, category, is_expense, amount_min, amount_max, day_min, day_max)
         values ($1, 'UPI FUNDS TRANSFER', 'Rent', true, 30000, 40000, 1, 3),
                ($1, 'CAFE NORTH', 'Bills', true, 10, 20, null, null)`,
        [familyId],
      );
      const inserted = await client.query(
        `insert into transactions (family_id, user_id, occurred_at, amount, dr_cr, payee, payee_norm, category, is_expense, source, import_key, edited_by_user)
         values ($1, $2, '2026-12-04T10:00:00+05:30', 500, 'DR', 'UPI FUNDS TRANSFER', 'UPI FUNDS TRANSFER', 'Uncategorised', true, 'csv', 'upi-500', false),
                ($1, $2, '2026-12-04T11:00:00+05:30', 15, 'DR', 'Cafe North', 'CAFE NORTH', 'Food & dining', true, 'csv', 'cafe-15', false)
         returning import_key, id::text`,
        [familyId, userId],
      );
      return inserted.rows as { import_key: string; id: string }[];
    });
    const upi = ids.find((row) => row.import_key === 'upi-500');
    const cafe = ids.find((row) => row.import_key === 'cafe-15');
    expect(upi && cafe).toBeTruthy();

    const recategorised = await call(transaction as never, {
      method: 'PATCH',
      url: `/api/transactions/${upi!.id}`,
      token,
      body: { category: 'Groceries', is_expense: true, apply_to_payee: true },
    });
    expect(recategorised.status).toBe(200);
    expect(recategorised.body.apply_to_payee).toBe(false);

    const widened = await call(transaction as never, {
      method: 'PATCH',
      url: `/api/transactions/${cafe!.id}`,
      token,
      body: { category: 'Groceries', is_expense: true, apply_to_payee: true },
    });
    expect(widened.status).toBe(200);

    const rules = await withTransaction(async (client) => {
      const found = await client.query(
        `select payee_pattern, category, is_expense, amount_min::text, amount_max::text, day_min, day_max
         from rules where family_id = $1 order by payee_pattern, amount_min nulls first`,
        [familyId],
      );
      return found.rows as RuleRow[];
    });
    const rent = rules.find((rule) => rule.payee_pattern === 'UPI FUNDS TRANSFER');
    expect(rules.filter((rule) => rule.payee_pattern === 'UPI FUNDS TRANSFER')).toHaveLength(1);
    expect(rent).toMatchObject({ category: 'Rent', is_expense: true, day_min: 1, day_max: 3 });
    expect(Number(rent?.amount_min)).toBe(30000);
    expect(Number(rent?.amount_max)).toBe(40000);
    const boundedCafe = rules.find((rule) => rule.payee_pattern === 'CAFE NORTH' && rule.amount_min != null);
    const openCafe = rules.find((rule) => rule.payee_pattern === 'CAFE NORTH' && rule.amount_min == null);
    expect(boundedCafe).toMatchObject({ category: 'Bills', is_expense: true, day_min: null, day_max: null });
    expect(Number(boundedCafe?.amount_min)).toBe(10);
    expect(Number(boundedCafe?.amount_max)).toBe(20);
    expect(openCafe).toMatchObject({ category: 'Groceries', is_expense: true, amount_min: null, amount_max: null });
  });
});
