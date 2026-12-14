import { withTransaction } from './_lib/db.js';
import { HttpError } from './_lib/errors.js';
import { api, requireUser, sendJson } from './_lib/http.js';
import { loadContext, viewUser } from './_lib/context.js';

/** GET /api/transactions?category=&month=&view= — spends for the category sheet. */
export default api(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
  const caller = await requireUser(req);
  const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
  const category = params.get('category')?.trim();
  const month = params.get('month')?.trim();
  if (!category) throw new HttpError(422, 'category: required');
  if (!month || !/^\d{4}-\d{2}$/.test(month)) throw new HttpError(422, 'month: expected YYYY-MM');
  const body = await withTransaction(async (client) => {
    const ctx = await loadContext(client, caller.id);
    const view = viewUser(ctx, params.get('view'));
    const result = await client.query(
      `select t.id::text, t.payee, t.amount::float8 as amount, t.category, t.user_id::text, u.name, fm.colour,
              to_char(t.occurred_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day,
              exists(select 1 from rules r where r.family_id = t.family_id and r.payee_pattern = t.payee_norm) as ruled
       from transactions t
       join users u on u.id = t.user_id
       join family_members fm on fm.user_id = t.user_id and fm.family_id = t.family_id
       where t.family_id = $1 and t.is_expense and t.category = $2
         and to_char(t.occurred_at at time zone 'Asia/Kolkata', 'YYYY-MM') = $3
         and ($4::uuid is null or t.user_id = $4)
       order by t.occurred_at desc`,
      [ctx.familyId, category, month, view],
    );
    const items = (result.rows as {
      id: string; payee: string; amount: number; category: string; user_id: string; name: string; colour: string; day: string; ruled: boolean;
    }[]).map((row) => ({
      id: row.id,
      payee: row.payee,
      amount: Number(row.amount),
      category: row.category,
      userId: row.user_id,
      name: row.name,
      colour: row.colour,
      day: row.day,
      ruled: row.ruled,
    }));
    return {
      category,
      month,
      total: items.reduce((sum, item) => sum + item.amount, 0),
      items,
    };
  });
  sendJson(res, 200, body);
});
