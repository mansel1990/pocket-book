import { afterAll, describe, expect, it } from 'vitest';
import password from './auth/password.ts';
import me from './me.ts';
import { withTransaction } from './_lib/db.ts';

type Payload = { status: number; body: Record<string, unknown> };

function call(handler: (req: never, res: never) => Promise<void>, input: { method: string; body?: unknown; token?: string }): Promise<Payload> {
  const req = {
    method: input.method,
    headers: input.token ? { authorization: `Bearer ${input.token}` } : {},
    body: input.body,
    url: '/api/test',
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
const ada = `pbauth-a-${stamp}`;
const bee = `pbauth-b-${stamp}`;

describe('password auth', () => {
  it('asks for the bank name when signing up', async () => {
    const created = await call(password as never, {
      method: 'POST',
      body: { mode: 'signup', username: 'ada', password: 'secret1', name: 'Ada' },
    });
    expect(created.status).toBe(422);
    expect(JSON.stringify(created.body)).toContain('bank');
  });

  afterAll(async () => {
    if (!process.env.DATABASE_URL) return;
    await withTransaction(async (client) => {
      await client.query("delete from families where name = 'Pocketbook auth test'");
      await client.query('delete from users where username = any($1)', [[ada, bee]]);
    });
  });

  it('starts a family, joins with the invite code, and reports coverage', async () => {
    if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) return;
    const created = await call(password as never, {
      method: 'POST',
      body: { mode: 'signup', username: ada, password: 'secret1', name: 'Ada', bank_name: 'Ada Lovelace', family_name: 'Pocketbook auth test' },
    });
    expect(created.status).toBe(200);
    const family = created.body.family as { invite_code: string };
    const joined = await call(password as never, {
      method: 'POST',
      body: { mode: 'signup', username: bee, password: 'secret2', name: 'Bee', bank_name: 'Bee', invite_code: family.invite_code },
    });
    expect(joined.status).toBe(200);
    expect((joined.body.family as { colour: string }).colour).toBe('member2');
    const token = created.body.jwt as string;
    const profile = await call(me as never, { method: 'GET', token });
    expect(profile.status).toBe(200);
    const members = profile.body.members as { name: string; coverage: string | null; colour: string }[];
    expect(members.map((member) => member.name).sort()).toEqual(['Ada', 'Bee']);
    expect(members.every((member) => member.coverage === null)).toBe(true);
    expect((profile.body.user as { bank_names: string[] }).bank_names).toEqual(['Ada Lovelace']);

    const familyId = (created.body.family as { id: string }).id;
    const adaId = (created.body.user as { id: string }).id;
    await withTransaction(async (client) => {
      await client.query(
        `insert into transactions (family_id, user_id, occurred_at, amount, dr_cr, payee, payee_norm, category, is_expense, source, import_key, edited_by_user)
         values ($1, $2, '2026-12-02T10:00:00+05:30', 100, 'DR', 'Bee Kumar', 'BEE KUMAR', 'Groceries', true, 'csv', 'bee-kumar', false),
                ($1, $2, '2026-12-03T10:00:00+05:30', 50, 'DR', 'Bee Kumar', 'BEE KUMAR', 'Groceries', true, 'csv', 'bee-kumar-edited', true)`,
        [familyId, adaId],
      );
    });
    const beeToken = joined.body.jwt as string;
    const stillBroad = await call(me as never, {
      method: 'PATCH',
      token: beeToken,
      body: { bank_names: ['Bee'], upi_handles: ['bee.example@okaxis'] },
    });
    expect(stillBroad.status).toBe(200);
    const before = await withTransaction(async (client) => {
      const rows = await client.query(
        'select import_key, is_expense, category from transactions where family_id = $1 order by import_key',
        [familyId],
      );
      return rows.rows as { import_key: string; is_expense: boolean; category: string }[];
    });
    expect(before.find((row) => row.import_key === 'bee-kumar')?.is_expense).toBe(true);

    const widened = await call(me as never, {
      method: 'PATCH',
      token: beeToken,
      body: { bank_names: ['Bee Kumar'], upi_handles: ['bee.example@okaxis'] },
    });
    expect(widened.status).toBe(200);
    expect((widened.body.user as { upi_handles: string[] }).upi_handles).toEqual(['bee.example@okaxis']);
    const after = await withTransaction(async (client) => {
      const rows = await client.query(
        'select import_key, is_expense, category, edited_by_user from transactions where family_id = $1',
        [familyId],
      );
      return rows.rows as { import_key: string; is_expense: boolean; category: string; edited_by_user: boolean }[];
    });
    const open = after.find((row) => row.import_key === 'bee-kumar');
    const edited = after.find((row) => row.import_key === 'bee-kumar-edited');
    expect(open).toMatchObject({ is_expense: false, category: 'Uncategorised' });
    expect(edited).toMatchObject({ is_expense: true, category: 'Groceries' });
  });
});
