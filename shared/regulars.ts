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

function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
}

/** Same payee in 4 or more months, each amount within 10% of the median. */
export function detectRegulars(rows: RegularRow[]): Regular[] {
  const grouped = new Map<string, RegularRow[]>();
  for (const row of rows) {
    const list = grouped.get(row.payeeNorm) ?? [];
    list.push(row);
    grouped.set(row.payeeNorm, list);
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
