import { describe, expect, it } from 'vitest';
import { formatInr } from './money.ts';
import { buildSummary, fullMonths, type Person, type Spend } from './stats.ts';

const people: Person[] = [
  { id: 'a', name: 'Sanjay', colour: 'member1', coverage: '2026-02-28' },
  { id: 'b', name: 'Mithila', colour: 'member2', coverage: '2026-02-28' },
];

const spends: Spend[] = [
  { id: '1', userId: 'a', amount: 100, category: 'Food & dining', payee: 'Cafe', payeeNorm: 'CAFE', day: '2026-01-01' },
  { id: '2', userId: 'a', amount: 50, category: 'Food & dining', payee: 'Cafe', payeeNorm: 'CAFE', day: '2026-01-20' },
  { id: '3', userId: 'b', amount: 80, category: 'Groceries', payee: 'Store', payeeNorm: 'STORE', day: '2026-01-02' },
  { id: '4', userId: 'a', amount: 40, category: 'Food & dining', payee: 'Cafe', payeeNorm: 'CAFE', day: '2026-02-01' },
  { id: '5', userId: 'b', amount: 10, category: 'Groceries', payee: 'Store', payeeNorm: 'STORE', day: '2026-02-03' },
];

describe('money', () => {
  it('groups rupees the way the mock-up does', () => {
    expect(formatInr(131000)).toBe('₹1.31L');
    expect(formatInr(13000)).toBe('₹13K');
    expect(formatInr(4163)).toBe('₹4,163');
  });
});

describe('full months', () => {
  it('treats a month as full only when every member covers its last day', () => {
    expect(fullMonths(people, '2026-01-01')).toEqual(['2026-01', '2026-02']);
    const behind: Person[] = [
      { id: 'a', name: 'Sanjay', colour: 'member1', coverage: '2026-02-10' },
      { id: 'b', name: 'Mithila', colour: 'member2', coverage: '2026-01-31' },
    ];
    expect(fullMonths(behind, '2026-01-01')).toEqual(['2026-01']);
  });
});

describe('summary', () => {
  it('averages spend through this day across full months and hides the family forecast when someone is behind', () => {
    const current = buildSummary({ people, spends, earliest: '2026-01-01', month: '2026-02' });
    expect(current.spent).toBe(50);
    // January through the 28th is 230, February is 50, so the usual by the 28th is 140.
    expect(current.usualByDay).toBe(140);
    expect(current.forecastText).toContain('usual month');
    expect(current.showMark).toBe(true);

    const stale = buildSummary({
      people: [
        { id: 'a', name: 'Sanjay', colour: 'member1', coverage: '2026-02-10' },
        { id: 'b', name: 'Mithila', colour: 'member2', coverage: '2026-01-31' },
      ],
      spends,
      earliest: '2026-01-01',
    });
    expect(stale.month).toBe('2026-02');
    expect(stale.forecastText).toContain('Mithila');
    expect(stale.segments.find((segment) => segment.userId === 'b')?.missing).toBe(true);
    expect(stale.behindNote).not.toContain('30 Nov');
    expect(stale.behindNote).toContain('31 Jan');
  });

  it('paces the family only as far as the oldest coverage this month', () => {
    const rows: Spend[] = [
      { id: 'j1', userId: 'a', amount: 100, category: 'Food & dining', payee: 'Cafe', payeeNorm: 'CAFE', day: '2026-01-03' },
      { id: 'j2', userId: 'b', amount: 40, category: 'Groceries', payee: 'Store', payeeNorm: 'STORE', day: '2026-01-04' },
      { id: 'd1', userId: 'a', amount: 10, category: 'Food & dining', payee: 'Cafe', payeeNorm: 'CAFE', day: '2026-12-03' },
      { id: 'd2', userId: 'a', amount: 100, category: 'Food & dining', payee: 'Cafe', payeeNorm: 'CAFE', day: '2026-12-10' },
      { id: 'd3', userId: 'b', amount: 20, category: 'Groceries', payee: 'Store', payeeNorm: 'STORE', day: '2026-12-04' },
      { id: 'd4', userId: 'b', amount: 80, category: 'Groceries', payee: 'Store', payeeNorm: 'STORE', day: '2026-12-12' },
    ];
    const summary = buildSummary({
      people: [
        { id: 'a', name: 'Sanjay', colour: 'member1', coverage: '2026-12-14' },
        { id: 'b', name: 'Mithila', colour: 'member2', coverage: '2026-12-05' },
      ],
      spends: rows,
      earliest: '2026-01-01',
    });
    expect(summary.range?.to).toBe('2026-12-14');
    expect(summary.spent).toBe(30);
    expect(summary.paceText).toContain('up to 5 Dec');
    expect(summary.behindNote).toContain("Mithila's spends stop at 5 Dec");
    expect(summary.forecastText).toBeNull();
    expect(summary.segments.find((segment) => segment.userId === 'b')?.missing).toBe(false);

    const sanjay = buildSummary({
      people: [
        { id: 'a', name: 'Sanjay', colour: 'member1', coverage: '2026-12-14' },
        { id: 'b', name: 'Mithila', colour: 'member2', coverage: '2026-12-05' },
      ],
      spends: rows,
      earliest: '2026-01-01',
      viewUserId: 'a',
    });
    expect(sanjay.spent).toBe(110);
    expect(sanjay.range?.to).toBe('2026-12-14');

    const november = buildSummary({
      people: [
        { id: 'a', name: 'Sanjay', colour: 'member1', coverage: '2026-12-14' },
        { id: 'b', name: 'Mithila', colour: 'member2', coverage: '2026-11-30' },
      ],
      spends: rows,
      earliest: '2026-01-01',
    });
    expect(november.segments.find((segment) => segment.userId === 'b')?.missing).toBe(true);
    expect(november.behindNote).toContain('30 Nov');
    expect(november.forecastText).toContain('Mithila');
    expect(november.spent).toBe(110);
  });
});
