import type { PoolClient } from './db.js';
import { recomputeRegulars } from './regulars.js';
import { isMemberTransfer, type TransferMember } from '../../shared/transfers.js';

/** Mark unedited rows that now match a member transfer as not spending. Rows stay in the table. */
export async function reclassifyTransfers(client: PoolClient, familyId: string): Promise<void> {
  const members = await client.query(
    `select u.id::text, u.bank_names, u.upi_handles
     from family_members fm
     join users u on u.id = fm.user_id
     where fm.family_id = $1`,
    [familyId],
  );
  const people: TransferMember[] = (members.rows as { id: string; bank_names: string[] | null; upi_handles: string[] | null }[]).map((member) => ({
    id: member.id,
    bankNames: member.bank_names ?? [],
    upiHandles: member.upi_handles ?? [],
  }));
  const txs = await client.query(
    `select id::text, user_id::text, payee_norm
     from transactions
     where family_id = $1 and edited_by_user = false`,
    [familyId],
  );
  for (const row of txs.rows as { id: string; user_id: string; payee_norm: string }[]) {
    const others = people.filter((member) => member.id !== row.user_id);
    if (!isMemberTransfer(row.payee_norm, others)) continue;
    await client.query(
      `update transactions
       set is_expense = false, category = 'Uncategorised', updated_at = now()
       where id = $1 and edited_by_user = false`,
      [row.id],
    );
  }
  await recomputeRegulars(client, familyId);
}
