import { payeeNorm } from './money.js';

/** UPI bank suffixes that may trail a one-word name. Not part of the person's name. */
export const UPI_SUFFIXES = new Set([
  'OKAXIS', 'OKICICI', 'OKHDFCBANK', 'OKSBI', 'YBL', 'IBL', 'PAYTM', 'UPI', 'AXL', 'OKPAYTM',
]);

export type TransferMember = {
  id: string;
  bankNames: string[];
  upiHandles: string[];
};

function containsTokens(haystack: string, needle: string): boolean {
  const hay = haystack.split(' ').filter(Boolean);
  const need = needle.split(' ').filter(Boolean);
  if (!need.length || need.length > hay.length) return false;
  for (let index = 0; index <= hay.length - need.length; index += 1) {
    if (need.every((token, offset) => hay[index + offset] === token)) return true;
  }
  return false;
}

/** One word matches the whole payee, or that payee with only UPI suffixes after it. */
export function matchesLabel(normalisedPayee: string, label: string): boolean {
  const needle = payeeNorm(label);
  if (!needle) return false;
  const tokens = needle.split(' ');
  if (tokens.length >= 2) return containsTokens(normalisedPayee, needle);
  const core = normalisedPayee.split(' ').filter(Boolean);
  while (core.length > 0 && UPI_SUFFIXES.has(core[core.length - 1])) core.pop();
  return core.length === 1 && core[0] === tokens[0];
}

export function isMemberTransfer(normalisedPayee: string, others: TransferMember[]): boolean {
  for (const member of others) {
    for (const name of member.bankNames) {
      if (matchesLabel(normalisedPayee, name)) return true;
    }
    for (const handle of member.upiHandles) {
      if (matchesLabel(normalisedPayee, handle)) return true;
    }
  }
  return false;
}
