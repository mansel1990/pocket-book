import { buildSummary } from '../shared/stats.js';
import { withTransaction } from './_lib/db.js';
import { HttpError } from './_lib/errors.js';
import { api, requireUser, sendJson } from './_lib/http.js';
import { loadContext, loadSpends, viewUser } from './_lib/context.js';

function queryValue(reqUrl: string | undefined, key: string): string | null {
  if (!reqUrl) return null;
  const value = new URL(reqUrl, 'http://localhost').searchParams.get(key);
  return value?.trim() || null;
}

/** GET /api/summary?month=&view= */
export default api(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
  const caller = await requireUser(req);
  const month = queryValue(req.url, 'month');
  if (month && !/^\d{4}-\d{2}$/.test(month)) throw new HttpError(422, 'month: expected YYYY-MM');
  const body = await withTransaction(async (client) => {
    const ctx = await loadContext(client, caller.id);
    const data = await loadSpends(client, ctx.familyId);
    return buildSummary({
      people: ctx.members,
      spends: data.spends,
      earliest: data.earliest,
      month,
      viewUserId: viewUser(ctx, queryValue(req.url, 'view')),
    });
  });
  sendJson(res, 200, body);
});
