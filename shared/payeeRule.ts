import { payeeNorm } from './money.js';

/** Payees that mean a channel, not one shop. A category change stays on that row. */
const GENERIC_PAYEES = ['UPI FUNDS TRANSFER', 'NET BANKING', 'ATM', 'CREDIT'];

function containsTokens(haystack: string, needle: string): boolean {
  const hay = haystack.split(' ').filter(Boolean);
  const need = needle.split(' ').filter(Boolean);
  if (!need.length || need.length > hay.length) return false;
  for (let index = 0; index <= hay.length - need.length; index += 1) {
    if (need.every((token, offset) => hay[index + offset] === token)) return true;
  }
  return false;
}

/** False for generic channels, so "always for this payee" cannot replace a bounded rule. */
export function allowsPayeeRule(payee: string): boolean {
  const norm = payeeNorm(payee);
  return !GENERIC_PAYEES.some((label) => containsTokens(norm, label));
}
