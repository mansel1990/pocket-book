import { describe, expect, it } from 'vitest';
import { extractAxioLink } from './axioLink.ts';

const LINK = 'https://storage.googleapis.com/walnut_reports/report.pdf?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Signature=abc';

describe('extractAxioLink', () => {
  it('pulls an Axio link out of surrounding text and drops trailing punctuation', () => {
    expect(extractAxioLink(LINK)).toBe(LINK);
    expect(extractAxioLink(`Axio sent this: ${LINK}.`)).toBe(LINK);
    expect(extractAxioLink(`Open (${LINK}) when you can`)).toBe(LINK);
    expect(extractAxioLink('https://storage.googleapis.com/other_bucket/file.csv')).toBeNull();
    expect(extractAxioLink('no link here')).toBeNull();
  });
});
