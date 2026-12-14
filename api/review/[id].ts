import { CATEGORIES } from '../../shared/categories.js';
import { withTransaction } from '../_lib/db.js';
import { HttpError } from '../_lib/errors.js';
import { api, readJson, requireUser, sendJson } from '../_lib/http.js';
import { loadContext } from '../_lib/context.js';
import { recomputeRegulars, savePayeeRule } from '../_lib/regulars.js';
import { isUuid } from '../_lib/ids.js';
import { allowsPayeeRule } from '../../shared/payeeRule.js';
import { reviewAnswerSchema, zodHttpError } from '../_lib/schemas.js';

/** POST /api/review/:id — { choice, make_rule? }. make_rule defaults to true. */
export default api(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
  const id = req.url?.split('?')[0]?.split('/').filter(Boolean).pop();
  if (!id || !isUuid(id)) throw new HttpError(404, 'Review item not found');
  const body = await readJson(req);
  const parsed = reviewAnswerSchema.safeParse(body);
  if (!parsed.success) throw zodHttpError(parsed.error);
  const wantRule = parsed.data.make_rule !== false;
  const choice = parsed.data.choice;

  const saved = await withTransaction(async (client) => {
    const ctx = await loadContext(client, (await requireUser(req)).id);
    const found = await client.query(
      `select ri.id::text, t.id::text as transaction_id, t.payee_norm, t.category, t.is_expense
       from review_items ri
       join transactions t on t.id = ri.transaction_id
       where ri.id = $1 and t.family_id = $2 and ri.resolved_at is null`,
      [id, ctx.familyId],
    );
    const row = found.rows[0] as { id: string; transaction_id: string; payee_norm: string; category: string; is_expense: boolean } | undefined;
    if (!row) throw new HttpError(404, 'Review item not found');
    const makeRule = wantRule && allowsPayeeRule(row.payee_norm);

    let category = row.category;
    let isExpense = row.is_expense;
    if (choice === 'Yes, expense') isExpense = true;
    else if (choice === 'No, not an expense') isExpense = false;
    else if ((CATEGORIES as readonly string[]).includes(choice)) {
      category = choice;
      isExpense = true;
    } else {
      throw new HttpError(422, 'choice: pick a category, or yes or no');
    }

    await client.query(
      `update transactions
       set category = $2, is_expense = $3, edited_by_user = true, updated_at = now()
       where id = $1`,
      [row.transaction_id, category, isExpense],
    );
    await client.query(
      'update review_items set resolved_at = now(), answer = $2 where id = $1',
      [row.id, choice],
    );
    if (makeRule) {
      await savePayeeRule(client, {
        familyId: ctx.familyId,
        userId: ctx.userId,
        payeeNorm: row.payee_norm,
        category,
        isExpense,
        exceptId: row.transaction_id,
      });
    }
    await recomputeRegulars(client, ctx.familyId);
    return { id: row.id, category, is_expense: isExpense, make_rule: makeRule };
  });
  sendJson(res, 200, saved);
});
