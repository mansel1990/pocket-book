import { withTransaction } from '../_lib/db.js';
import { HttpError } from '../_lib/errors.js';
import { api, requireUser, sendJson } from '../_lib/http.js';
import { loadContext } from '../_lib/context.js';
import { recomputeRegulars } from '../_lib/regulars.js';

/** POST /api/regulars/recompute — rebuild regulars with the TypeScript detector after an import. */
export default api(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
  const caller = await requireUser(req);
  const body = await withTransaction(async (client) => {
    const ctx = await loadContext(client, caller.id);
    await recomputeRegulars(client, ctx.familyId);
    const count = await client.query('select count(*)::int as n from regulars where family_id = $1', [ctx.familyId]);
    return { regulars: (count.rows[0] as { n: number }).n };
  });
  sendJson(res, 200, body);
});
