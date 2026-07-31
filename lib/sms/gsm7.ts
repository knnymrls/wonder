// GSM-7 normalization for SMS bodies — pure, no SDK imports, so it's safe to use
// from the Convex (V8) runtime. Maps common non-GSM punctuation (smart quotes,
// dashes, ellipsis) to ASCII, then drops anything still outside printable ASCII
// (special spaces, emoji) so a teaser can't blow up into multi-segment unicode.

const GSM7_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/[‘’‛′]/g, "'"], // curly / prime single quotes
  [/[“”″]/g, '"'], // curly double quotes
  [/[–—−]/g, '-'], // en dash, em dash, minus
  [/…/g, '...'], // ellipsis
]

export function toGsm7(text: string): string {
  let s = text
  for (const [re, rep] of GSM7_REPLACEMENTS) s = s.replace(re, rep)
  // Keep newlines/tabs; drop other control + non-ASCII.
  return s.replace(/[^\n\t -~]/g, '')
}
