/** Durations only. Never include tokens, PINs, phone numbers, or user ids. */
export function logAuthTiming(flow: string, stages: Record<string, number>): void {
  const total = stages.totalMs ?? 0;
  const slow = total >= 400 || Object.values(stages).some((ms) => ms >= 250);
  if (!slow && process.env.AUTH_TIMING !== '1') return;
  console.info(`[AUTH_TIMING] ${flow} ${JSON.stringify(stages)}`);
}
