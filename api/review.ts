import { CATEGORIES } from '../shared/categories.js';
import { formatInr } from '../shared/money.js';
import { withTransaction } from './_lib/db.js';
import { HttpError } from './_lib/errors.js';
import { api, requireUser, sendJson } from './_lib/http.js';
import { loadContext } from './_lib/context.js';

const YES_NO = ['Yes, expense', 'No, not an expense'];

function prompt(kind: string, payee: string): string {
  if (kind === 'investment_expense') return 'Marked as expense, but the category is Investment. Is this an expense?';
  if (kind === 'investment_like') return 'This looks like an investment, but it is marked as an expense. Is this an expense?';
  if (kind === 'transfer_expense') return 'Category is Transfer but it is marked as expense. Which category?';
  if (kind === 'person_payment') return `Payment over ${formatInr(10000)} with no category. Which category?`;
  return `No category yet. Your pick applies to every ${payee} spend.`;
}

function options(kind: string): string[] {
  if (kind === 'investment_expense' || kind === 'investment_like') return YES_NO;
  return [...CATEGORIES];
}

/** GET /api/review — open review items for the family. */
export default api(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
  const caller = await requireUser(req);
  const items = await withTransaction(async (client) => {
    const ctx = await loadContext(client, caller.id);
    const result = await client.query(
      `select ri.id::text, ri.kind, ri.transaction_id::text, t.payee, t.amount::float8 as amount, t.category, u.name
       from review_items ri
       join transactions t on t.id = ri.transaction_id
       join users u on u.id = t.user_id
       where t.family_id = $1 and ri.resolved_at is null
         -- Small or old uncategorised spends stay in Not sorted without a question.
         and not (ri.kind = 'uncategorised' and (t.amount < 500 or t.occurred_at < now() - interval '90 days'))
       order by t.occurred_at desc`,
      [ctx.familyId],
    );
    return (result.rows as { id: string; kind: string; transaction_id: string; payee: string; amount: number; category: string; name: string }[]).map((row) => ({
      id: row.id,
      kind: row.kind,
      transactionId: row.transaction_id,
      payee: row.payee,
      amount: Number(row.amount),
      category: row.category,
      name: row.name,
      prompt: prompt(row.kind, row.payee),
      options: options(row.kind),
    }));
  });
  sendJson(res, 200, { items });
});
