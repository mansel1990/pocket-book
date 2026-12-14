import { describe, expect, it } from 'vitest';
import { allowsPayeeRule } from './payeeRule.ts';

describe('allowsPayeeRule', () => {
  it('refuses generic channels and allows a real payee', () => {
    expect(allowsPayeeRule('UPI FUNDS TRANSFER')).toBe(false);
    expect(allowsPayeeRule('upi funds transfer')).toBe(false);
    expect(allowsPayeeRule('NET BANKING')).toBe(false);
    expect(allowsPayeeRule('ATM WITHDRAWAL')).toBe(false);
    expect(allowsPayeeRule('CREDIT CARD BILL PAYMENT')).toBe(false);
    expect(allowsPayeeRule('Zomato')).toBe(true);
    expect(allowsPayeeRule('Cafe North')).toBe(true);
  });
});
