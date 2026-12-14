import type { PoolClient } from './db.js';
import { HttpError } from './errors.js';
import type { Person, Spend } from '../../shared/stats.js';

export type Member = Person & { bankNames: string[] };

export type FamilyContext = {
  userId: string;
  username: string;
  name: string;
  bankNames: string[];
  upiHandles: string[];
  familyId: string;
  familyName: string;
  inviteCode: string;
  members: Member[];
};

export async function loadContext(client: PoolClient, userId: string): Promise<FamilyContext> {
  const user = await client.query(
    `select u.id::text, u.username, u.name, u.bank_names, u.upi_handles,
            f.id::text as family_id, f.name as family_name, f.invite_code
     from users u
     join family_members fm on fm.user_id = u.id
     join families f on f.id = fm.family_id
     where u.id = $1`,
    [userId],
  );
  const row = user.rows[0] as
    | {
      id: string;
      username: string;
      name: string;
      bank_names: string[] | null;
      upi_handles: string[] | null;
      family_id: string;
      family_name: string;
      invite_code: string;
    }
    | undefined;
  if (!row) throw new HttpError(401, 'invalid or expired token');
  const members = await client.query(
    `select u.id::text, u.name, u.bank_names, fm.colour,
            (select to_char(max(t.occurred_at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')
             from transactions t
             where t.family_id = fm.family_id and t.user_id = u.id) as coverage
     from family_members fm
     join users u on u.id = fm.user_id
     where fm.family_id = $1
     order by fm.joined_at`,
    [row.family_id],
  );
  return {
    userId: row.id,
    username: row.username,
    name: row.name,
    bankNames: row.bank_names ?? [],
    upiHandles: row.upi_handles ?? [],
    familyId: row.family_id,
    familyName: row.family_name,
    inviteCode: row.invite_code,
    members: (members.rows as { id: string; name: string; bank_names: string[]; colour: string; coverage: string | null }[]).map((member) => ({
      id: member.id,
      name: member.name,
      colour: member.colour,
      coverage: member.coverage,
      bankNames: member.bank_names ?? [],
    })),
  };
}

export async function loadSpends(client: PoolClient, familyId: string): Promise<{ spends: Spend[]; earliest: string | null; regularPayees: Set<string> }> {
  const [tx, earliest, regulars] = await Promise.all([
    client.query(
      `select id::text, user_id::text, amount::float8 as amount, category, payee, payee_norm,
              to_char(occurred_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day
       from transactions
       where family_id = $1 and is_expense`,
      [familyId],
    ),
    client.query(
      `select to_char(min(occurred_at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') as day
       from transactions where family_id = $1`,
      [familyId],
    ),
    client.query('select payee_norm from regulars where family_id = $1', [familyId]),
  ]);
  return {
    spends: (tx.rows as { id: string; user_id: string; amount: number; category: string; payee: string; payee_norm: string; day: string }[]).map((row) => ({
      id: row.id,
      userId: row.user_id,
      amount: Number(row.amount),
      category: row.category,
      payee: row.payee,
      payeeNorm: row.payee_norm,
      day: row.day,
    })),
    earliest: (earliest.rows[0] as { day: string | null } | undefined)?.day ?? null,
    regularPayees: new Set((regulars.rows as { payee_norm: string }[]).map((row) => row.payee_norm)),
  };
}

export function viewUser(ctx: FamilyContext, view: string | null): string | null {
  if (!view || view === 'family') return null;
  if (!ctx.members.some((member) => member.id === view)) throw new HttpError(404, 'That person is not in this family');
  return view;
}
