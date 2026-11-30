/**
 * Extracts unique @username mentions from post or comment text.
 * Matches `@username` at start of string or preceded by whitespace.
 */
export function extractMentions(text?: string | null): string[] {
  if (!text) return [];
  const matches = text.matchAll(/(?:^|\s)@([a-zA-Z0-9_]{2,30})/g);
  const seen = new Set<string>();
  for (const m of matches) {
    if (m[1]) seen.add(m[1]);
  }
  return Array.from(seen);
}
