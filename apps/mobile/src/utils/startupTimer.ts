const BOOT_TIME = Date.now();
const recorded = new Set<string>();

/**
 * Lightweight dev-only startup timing logger.
 * Records elapsed milliseconds from module initialization.
 */
export function markStartup(label: string): void {
  if (!__DEV__) return;
  if (recorded.has(label)) return;
  recorded.add(label);
  const elapsed = Date.now() - BOOT_TIME;
  // eslint-disable-next-line no-console
  console.log(`[startup] ${label}: +${elapsed}ms`);
}

export function getStartupElapsedMs(): number {
  return Date.now() - BOOT_TIME;
}
