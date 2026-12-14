import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('axio import checks', () => {
  it('checks payee merge, transfers, jwt, and link source without a database', () => {
    const python = process.platform === 'win32' ? 'py' : 'python3';
    const args = process.platform === 'win32' ? ['-3', 'api/import.py', 'checks'] : ['api/import.py', 'checks'];
    const out = execFileSync(python, args, { encoding: 'utf8', timeout: 60000 });
    expect(JSON.parse(out)).toEqual({ ok: true });
  });
});

describe('axio import', () => {
  it('matches the checked exports and does not duplicate rows', () => {
    const python = process.platform === 'win32' ? 'py' : 'python3';
    const args = process.platform === 'win32' ? ['-3', 'api/import.py', 'selftest'] : ['api/import.py', 'selftest'];
    const out = execFileSync(python, args, { encoding: 'utf8', timeout: 120000 });
    const report = JSON.parse(out) as {
      ok: boolean;
      csv_rows: number;
      pdf_rows: number;
      expense: string;
      mithila_rows: number;
      second_new: number;
      overlap_new: number;
      pdf_new: number;
      pdf_updated: number;
      top_up_new: number;
    };
    expect(report.ok).toBe(true);
    expect(report.csv_rows).toBe(1349);
    expect(report.pdf_rows).toBe(1349);
    expect(report.expense).toBe('1295925.39');
    expect(report.mithila_rows).toBe(2102);
    expect(report.second_new).toBe(0);
    expect(report.overlap_new).toBe(0);
    expect(report.pdf_new).toBe(0);
    expect(report.pdf_updated).toBe(0);
    expect(report.top_up_new).toBeGreaterThan(0);
  }, 120000);
});
