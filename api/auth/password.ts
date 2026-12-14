import { randomBytes } from 'node:crypto';
import { withTransaction } from '../_lib/db.js';
import { HttpError } from '../_lib/errors.js';
import { api, readJson, sendJson } from '../_lib/http.js';
import { signUserJwt } from '../_lib/jwt.js';
import { hashPassword, verifyPassword } from '../_lib/password.js';
import { passwordAuthSchema, zodHttpError } from '../_lib/schemas.js';

const COLOURS = ['member1', 'member2', 'member3'] as const;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type UserRow = { id: string; username: string; name: string; password_hash: string };

function inviteCode(): string {
  const bytes = randomBytes(6);
  return [...bytes].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

/**
 * POST /api/auth/password
 * { mode, username, password, name?, invite_code?, family_name? } → { jwt, user, family }
 */
export default api(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
  const body = await readJson(req);
  const parsed = passwordAuthSchema.safeParse(body);
  if (!parsed.success) throw zodHttpError(parsed.error);
  const { mode, username, password, name, bank_name: bankName, invite_code: inviteCodeInput, family_name: familyNameInput } = parsed.data;

  const session = await withTransaction(async (db) => {
    const found = await db.query(
      'select id::text, username, name, password_hash from users where lower(username) = $1',
      [username],
    );
    const existing = found.rows[0] as UserRow | undefined;

    if (mode === 'signin') {
      if (!existing || !(await verifyPassword(password, existing.password_hash))) {
        throw new HttpError(401, 'Username or password is wrong');
      }
      const family = await db.query(
        `select f.id::text, f.name, f.invite_code, fm.colour
         from family_members fm
         join families f on f.id = fm.family_id
         where fm.user_id = $1`,
        [existing.id],
      );
      const row = family.rows[0] as { id: string; name: string; invite_code: string; colour: string } | undefined;
      if (!row) throw new HttpError(401, 'Username or password is wrong');
      return { user: existing, family: { id: row.id, name: row.name, invite_code: row.invite_code, colour: row.colour } };
    }

    if (existing) throw new HttpError(409, 'That username is taken. Sign in instead?');
    const display = name!.trim();
    const saved = await db.query(
      `insert into users (username, password_hash, name, bank_names)
       values ($1, $2, $3, $4)
       returning id::text, username, name, password_hash`,
      [username, await hashPassword(password), display, [bankName!.trim()]],
    );
    const user = saved.rows[0] as UserRow;

    let familyId: string;
    let familyName: string;
    let code: string;
    let colour: string;

    if (inviteCodeInput) {
      const family = await db.query(
        'select id::text, name, invite_code from families where lower(invite_code) = lower($1)',
        [inviteCodeInput],
      );
      const row = family.rows[0] as { id: string; name: string; invite_code: string } | undefined;
      if (!row) throw new HttpError(404, 'That invite code does not match a family');
      const count = await db.query('select count(*)::int as n from family_members where family_id = $1', [row.id]);
      const n = (count.rows[0] as { n: number }).n;
      if (n >= COLOURS.length) throw new HttpError(409, 'This family already has three people');
      colour = COLOURS[n];
      await db.query(
        'insert into family_members (family_id, user_id, colour) values ($1, $2, $3)',
        [row.id, user.id, colour],
      );
      familyId = row.id;
      familyName = row.name;
      code = row.invite_code;
    } else {
      familyName = familyNameInput?.trim() || `${display}'s family`;
      colour = COLOURS[0];
      const inserted = await db.query(
        'insert into families (name, invite_code) values ($1, $2) returning id::text, invite_code',
        [familyName, inviteCode()],
      );
      const created = inserted.rows[0] as { id: string; invite_code: string };
      await db.query(
        'insert into family_members (family_id, user_id, colour) values ($1, $2, $3)',
        [created.id, user.id, colour],
      );
      familyId = created.id;
      code = created.invite_code;
    }

    return { user, family: { id: familyId, name: familyName, invite_code: code, colour } };
  });

  const jwt = await signUserJwt({ id: session.user.id, username: session.user.username });
  sendJson(res, 200, {
    jwt,
    user: { id: session.user.id, username: session.user.username, name: session.user.name },
    family: session.family,
  });
});
