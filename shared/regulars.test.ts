import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detectRegulars, type RegularRow } from './regulars.ts';

function row(month: string, amount: number, category = 'Bills'): RegularRow {
  return {
    id: `${month}-${amount}`,
    payee: 'Vivish Technologies',
    payeeNorm: 'VIVISH TECHNOLOGIES',
    amount,
    category,
    month,
    day: `${month}-02`,
  };
}

describe('detectRegulars', () => {
  it('is the only regulars detector and returns the same regulars for the same rows', () => {
    const source = readFileSync(new URL('../api/pocket_rules.py', import.meta.url), 'utf8');
    expect(source).not.toContain('def detect_regulars');
    const rows = [
      row('2026-01', 23695),
      row('2026-04', 23695),
      row('2026-07', 24000),
      row('2026-10', 23695, 'Uncategorised'),
    ];
    const once = detectRegulars(rows);
    const twice = detectRegulars(rows);
    expect(twice).toEqual(once);
    expect(once).toEqual([
      {
        payeeNorm: 'VIVISH TECHNOLOGIES',
        payee: 'Vivish Technologies',
        amount: 23695,
        everyMonths: 3,
        category: 'Bills',
        transactionId: '2026-10-23695',
        since: '2026-01',
      },
    ]);
  });
});
