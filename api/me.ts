import { withTransaction } from './_lib/db.js';
import { HttpError } from './_lib/errors.js';
import { api, readJson, requireUser, sendJson } from './_lib/http.js';
import { loadContext, type FamilyContext } from './_lib/context.js';
import { reclassifyTransfers } from './_lib/reclassify.js';
import { patchMeSchema, zodHttpError } from './_lib/schemas.js';

function profile(ctx: FamilyContext) {
  return {
    user: {
      id: ctx.userId,
      username: ctx.username,
      name: ctx.name,
      bank_names: ctx.bankNames,
      upi_handles: ctx.upiHandles,
    },
    family: { id: ctx.familyId, name: ctx.familyName, invite_code: ctx.inviteCode },
    members: ctx.members.map((member) => ({
      id: member.id,
      name: member.name,
      colour: member.colour,
      coverage: member.coverage,
      bank_names: member.bankNames,
    })),
  };
}

function uniqueLabels(values: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const value of values) {
    const label = value.trim();
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    kept.push(label);
  }
  return kept;
}

/** GET /api/me and PATCH /api/me { bank_names, upi_handles }. */
export default api(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'PATCH') throw new HttpError(405, 'method not allowed');
  const caller = await requireUser(req);
  if (req.method === 'GET') {
    const body = await withTransaction(async (client) => profile(await loadContext(client, caller.id)));
    sendJson(res, 200, body);
    return;
  }

  const parsed = patchMeSchema.safeParse(await readJson(req));
  if (!parsed.success) throw zodHttpError(parsed.error);
  const bankNames = uniqueLabels(parsed.data.bank_names);
  const upiHandles = uniqueLabels(parsed.data.upi_handles);
  const body = await withTransaction(async (client) => {
    const ctx = await loadContext(client, caller.id);
    await client.query(
      'update users set bank_names = $2, upi_handles = $3 where id = $1',
      [ctx.userId, bankNames, upiHandles],
    );
    await reclassifyTransfers(client, ctx.familyId);
    return profile(await loadContext(client, caller.id));
  });
  sendJson(res, 200, body);
});
