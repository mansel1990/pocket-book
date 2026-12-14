import { withTransaction } from '../_lib/db.js';
import { HttpError } from '../_lib/errors.js';
import { api, readJson, requireUser, sendJson } from '../_lib/http.js';
import { loadContext } from '../_lib/context.js';
import { recomputeRegulars, savePayeeRule } from '../_lib/regulars.js';
import { isUuid } from '../_lib/ids.js';
import { allowsPayeeRule } from '../../shared/payeeRule.js';
import { patchTransactionSchema, zodHttpError } from '../_lib/schemas.js';

/** PATCH /api/transactions/:id — { category, is_expense, apply_to_payee }. apply_to_payee defaults to true. */
export default api(async (req, res) => {
  if (req.method !== 'PATCH') throw new HttpError(405, 'method not allowed');
  const id = req.url?.split('?')[0]?.split('/').filter(Boolean).pop();
  if (!id || !isUuid(id)) throw new HttpError(404, 'Transaction not found');
  const body = await readJson(req);
  const parsed = patchTransactionSchema.safeParse(body);
  if (!parsed.success) throw zodHttpError(parsed.error);
  const wantRule = parsed.data.apply_to_payee !== false;

  const saved = await withTransaction(async (client) => {
    const ctx = await loadContext(client, (await requireUser(req)).id);
    const found = await client.query(
      'select id::text, payee_norm from transactions where id = $1 and family_id = $2',
      [id, ctx.familyId],
    );
    const row = found.rows[0] as { id: string; payee_norm: string } | undefined;
    if (!row) throw new HttpError(404, 'Transaction not found');
    const apply = wantRule && allowsPayeeRule(row.payee_norm);
    await client.query(
      `update transactions
       set category = $2, is_expense = $3, edited_by_user = true, updated_at = now()
       where id = $1`,
      [row.id, parsed.data.category, parsed.data.is_expense],
    );
    if (apply) {
      await savePayeeRule(client, {
        familyId: ctx.familyId,
        userId: ctx.userId,
        payeeNorm: row.payee_norm,
        category: parsed.data.category,
        isExpense: parsed.data.is_expense,
        exceptId: row.id,
      });
    }
    await recomputeRegulars(client, ctx.familyId);
    return { id: row.id, category: parsed.data.category, is_expense: parsed.data.is_expense, apply_to_payee: apply };
  });
  sendJson(res, 200, saved);
});
