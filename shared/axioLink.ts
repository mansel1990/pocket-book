const AXIO_LINK = /https:\/\/storage\.googleapis\.com\/walnut_reports\/\S+/;

/** First Axio export link in a share or clipboard blob, without trailing punctuation. */
export function extractAxioLink(text: string): string | null {
  const found = text.match(AXIO_LINK);
  if (!found) return null;
  return found[0].replace(/[.,;:!?)\]]+$/g, '');
}
