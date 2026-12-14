import { buildTrends } from '../shared/stats.js';
import { withTransaction } from './_lib/db.js';
import { HttpError } from './_lib/errors.js';
import { api, requireUser, sendJson } from './_lib/http.js';
import { loadContext, loadSpends, viewUser } from './_lib/context.js';

/** GET /api/trends?view= */
export default api(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
  const caller = await requireUser(req);
  const view = new URL(req.url ?? '/', 'http://localhost').searchParams.get('view');
  const body = await withTransaction(async (client) => {
    const ctx = await loadContext(client, caller.id);
    const data = await loadSpends(client, ctx.familyId);
    return buildTrends({
      people: ctx.members,
      spends: data.spends,
      earliest: data.earliest,
      regularPayees: data.regularPayees,
      viewUserId: viewUser(ctx, view),
    });
  });
  sendJson(res, 200, body);
});
