import { isRegularPayee } from '../shared/regulars.js';
import { isBigOneOff } from '../shared/categories.js';
import { formatInr, shortDate } from '../shared/money.js';
import { regularQuestion } from '../shared/regulars.js';
import { withTransaction } from './_lib/db.js';
import { HttpError } from './_lib/errors.js';
import { api, requireUser, sendJson } from './_lib/http.js';
import { loadContext } from './_lib/context.js';

/** GET /api/regulars — repeats, one open question, and big one-offs for the year. */
export default api(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
  const caller = await requireUser(req);
  const body = await withTransaction(async (client) => {
    const ctx = await loadContext(client, caller.id);
    const regulars = await client.query(
      `select r.payee_norm, r.amount::float8 as amount, r.every_months, r.category,
              (select t.payee from transactions t
               where t.family_id = r.family_id and t.payee_norm = r.payee_norm and t.is_expense
               order by t.occurred_at desc limit 1) as payee,
              (select t.id::text from transactions t
               where t.family_id = r.family_id and t.payee_norm = r.payee_norm and t.is_expense
               order by t.occurred_at desc limit 1) as transaction_id,
              (select to_char(min(t.occurred_at at time zone 'Asia/Kolkata'), 'YYYY-MM')
               from transactions t
               where t.family_id = r.family_id and t.payee_norm = r.payee_norm and t.is_expense) as since
       from regulars r
       where r.family_id = $1
       order by r.amount desc`,
      [ctx.familyId],
    );
    const rules = await client.query('select payee_pattern from rules where family_id = $1', [ctx.familyId]);
    const ruled = new Set((rules.rows as { payee_pattern: string }[]).map((row) => row.payee_pattern));
    const items = (regulars.rows as {
      payee_norm: string; amount: number; every_months: number; category: string;
      payee: string | null; transaction_id: string | null; since: string | null;
    }[]).map((row) => ({
      payeeNorm: row.payee_norm,
      payee: row.payee ?? row.payee_norm,
      amount: Number(row.amount),
      everyMonths: row.every_months,
      category: row.category,
      transactionId: row.transaction_id,
      since: row.since ?? '2026-01',
      frequency: row.every_months === 1 ? 'Monthly' : `Every ${row.every_months} months`,
    }));
    const monthly = items.reduce((total, item) => total + item.amount / item.everyMonths, 0);
    const questionSource = items
      .filter((item) => (item.category === 'Uncategorised' || item.category === 'Bills') && !ruled.has(item.payeeNorm) && item.transactionId)
      .sort((a, b) => (a.category === 'Uncategorised' ? 0 : 1) - (b.category === 'Uncategorised' ? 0 : 1) || b.amount - a.amount)[0];
    const yearRow = await client.query(
      `select to_char(max(occurred_at at time zone 'Asia/Kolkata'), 'YYYY') as year
       from transactions where family_id = $1`,
      [ctx.familyId],
    );
    const year = (yearRow.rows[0] as { year: string | null }).year;
    const bigRows = year
      ? await client.query(
        `select t.payee, t.amount::float8 as amount, t.category, t.payee_norm, t.user_id::text,
                to_char(t.occurred_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, u.name
         from transactions t
         join users u on u.id = t.user_id
         where t.family_id = $1 and t.is_expense
           and to_char(t.occurred_at at time zone 'Asia/Kolkata', 'YYYY') = $2
         order by t.amount desc`,
        [ctx.familyId, year],
      )
      : { rows: [] };
    const regularPayees = new Set(items.map((item) => item.payeeNorm));
    const big = (bigRows.rows as { payee: string; amount: number; category: string; payee_norm: string; user_id: string; day: string; name: string }[])
      .filter((row) => isBigOneOff(Number(row.amount), row.category, isRegularPayee(regularPayees, row.payee_norm)))
      .map((row) => ({
        payee: row.payee,
        amount: Number(row.amount),
        category: row.category,
        day: row.day,
        dateLabel: shortDate(row.day),
        userId: row.user_id,
        name: row.name,
      }));
    return {
      monthlyCost: monthly,
      headline: `${formatInr(monthly)} a month, before anyone decides to spend`,
      question: questionSource?.transactionId
        ? {
          transactionId: questionSource.transactionId,
          payee: questionSource.payee,
          amount: questionSource.amount,
          category: questionSource.category,
          prompt: regularQuestion({
            payeeNorm: questionSource.payeeNorm,
            payee: questionSource.payee,
            amount: questionSource.amount,
            everyMonths: questionSource.everyMonths,
            category: questionSource.category,
            transactionId: questionSource.transactionId,
            since: questionSource.since,
          }),
          options: ['Child studies', 'Bills', 'Something else'],
        }
        : null,
      items,
      big,
    };
  });
  sendJson(res, 200, body);
});
