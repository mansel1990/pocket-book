export type RegularRow = {
  id: string;
  payee: string;
  payeeNorm: string;
  amount: number;
  category: string;
  month: string;
  day: string;
};

export type Regular = {
  payeeNorm: string;
  payee: string;
  amount: number;
  everyMonths: number;
  category: string;
  transactionId: string;
  since: string;
};

const MIN_PREFIX = 10;

/** True when the payee is a detected regular, also when one name is a cut-off version of the other. */
export function isRegularPayee(regulars: Set<string>, payeeNorm: string): boolean {
  if (regulars.has(payeeNorm)) return true;
  for (const key of regulars) {
    if (key.length >= MIN_PREFIX && payeeNorm.startsWith(key)) return true;
  }
  return false;
}

function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
}

/** Same payee in 4 or more months, each amount within 10% of the median. */
export function detectRegulars(rows: RegularRow[]): Regular[] {
  // Axio cuts long payee names, so "VIVISH TECHNOLOGIES PRIVA" and
  // "VIVISH TECHNOLOGIES PRIVATE LIMITED" are one payee. Group by the shortest name that starts the others.
  const keys: string[] = [];
  const keyOf = new Map<string, string>();
  for (const norm of [...new Set(rows.map((row) => row.payeeNorm))].sort((a, b) => a.length - b.length)) {
    const parent = keys.find((key) => key.length >= MIN_PREFIX && norm.startsWith(key));
    if (parent) keyOf.set(norm, parent);
    else { keys.push(norm); keyOf.set(norm, norm); }
  }
  const grouped = new Map<string, RegularRow[]>();
  for (const row of rows) {
    const key = keyOf.get(row.payeeNorm) ?? row.payeeNorm;
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }
  const found: Regular[] = [];
  for (const [payeeNorm, txs] of grouped) {
    let best: { txs: RegularRow[]; median: number } | null = null;
    for (const anchor of txs) {
      if (anchor.amount <= 0) continue;
      const perMonth = new Map<string, RegularRow>();
      for (const tx of txs) {
        if (Math.abs(tx.amount - anchor.amount) / anchor.amount > 0.1) continue;
        const current = perMonth.get(tx.month);
        if (!current || Math.abs(tx.amount - anchor.amount) < Math.abs(current.amount - anchor.amount)) {
          perMonth.set(tx.month, tx);
        }
      }
      if (perMonth.size < 4) continue;
      const amounts = [...perMonth.values()].map((tx) => tx.amount).sort((a, b) => a - b);
      const median = amounts[Math.floor(amounts.length / 2)];
      if (median <= 0 || amounts.some((amount) => Math.abs(amount - median) / median > 0.1)) continue;
      if (!best || perMonth.size > best.txs.length) {
        best = { txs: [...perMonth.values()], median };
      }
    }
    if (!best) continue;
    const months = [...new Set(best.txs.map((tx) => tx.month))].sort();
    const gaps = months.slice(1).map((month, index) => monthIndex(month) - monthIndex(months[index]));
    const ordered = [...gaps].sort((a, b) => a - b);
    const everyMonths = gaps.length === 0 ? 1 : Math.max(1, Math.round(ordered[Math.floor(ordered.length / 2)]));
    const counts = new Map<string, number>();
    for (const tx of best.txs) counts.set(tx.category, (counts.get(tx.category) ?? 0) + 1);
    const category = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const latest = [...best.txs].sort((a, b) => (a.month + a.day).localeCompare(b.month + b.day)).at(-1)!;
    found.push({
      payeeNorm,
      payee: latest.payee,
      amount: Math.round(best.median * 100) / 100,
      everyMonths,
      category,
      transactionId: latest.id,
      since: months[0],
    });
  }
  found.sort((a, b) => b.amount - a.amount);
  return found;
}

export function regularQuestion(regular: Regular): string {
  const every = regular.everyMonths === 1 ? 'every month' : `every ${regular.everyMonths} months`;
  const since = new Date(`${regular.since}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  return `Paid ${every} since ${since}, filed under ${regular.category}. What is it for?`;
}
