import { describe, expect, it } from 'vitest';
import { payeeNorm } from './money.ts';
import { isMemberTransfer, matchesLabel } from './transfers.ts';

const sanjay = { id: 's', bankNames: ['Sanjay'], upiHandles: ['sanjay.example@okaxis'] };
const mithila = { id: 'm', bankNames: ['Mithila Kannan'], upiHandles: ['mithila.example@okicici'] };

describe('member transfers', () => {
  it('lets a one-word name match only the whole payee or a UPI suffix', () => {
    expect(matchesLabel(payeeNorm('Sanjay'), 'Sanjay')).toBe(true);
    expect(matchesLabel(payeeNorm('SANJAY OKAXIS'), 'Sanjay')).toBe(true);
    expect(matchesLabel(payeeNorm('SANJAY KUMAR'), 'Sanjay')).toBe(false);
    expect(matchesLabel(payeeNorm('SANJAYKUMAR'), 'Sanjay')).toBe(false);
    expect(isMemberTransfer(payeeNorm('SANJAY KUMAR'), [sanjay])).toBe(false);
    expect(isMemberTransfer(payeeNorm('sanjay.example@okaxis'), [sanjay])).toBe(true);
  });

  it('keeps a multi-word name as an in-order token match', () => {
    expect(isMemberTransfer(payeeNorm('MITHILA KANNAN'), [mithila])).toBe(true);
    expect(isMemberTransfer(payeeNorm('MITHILA.KANNAN@OKAXIS'), [mithila])).toBe(true);
    expect(isMemberTransfer(payeeNorm('MITHILA SERVICES'), [mithila])).toBe(false);
  });
});
