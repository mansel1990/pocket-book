import { buildHabits } from '../shared/stats.js';
import { withTransaction } from './_lib/db.js';
import { HttpError } from './_lib/errors.js';
import { api, requireUser, sendJson } from './_lib/http.js';
import { loadContext, loadSpends } from './_lib/context.js';

/** GET /api/habits — family-wide, January through the last full month. */
export default api(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
  const caller = await requireUser(req);
  const body = await withTransaction(async (client) => {
    const ctx = await loadContext(client, caller.id);
    const data = await loadSpends(client, ctx.familyId);
    return buildHabits({ people: ctx.members, spends: data.spends, earliest: data.earliest });
  });
  sendJson(res, 200, body);
});
