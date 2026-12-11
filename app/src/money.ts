// Money is held as integer satang (1 THB = 100 satang) so no floating-point error can creep into balances.

export type Satang = bigint;

/** Converts a THB amount from the API (e.g. 1000.5) to satang. Returns null if it has more than 2 decimals. */
export function toSatang(thb: number): Satang | null {
  if (!Number.isFinite(thb)) return null;
  const scaled = Math.round(thb * 100);
  if (Math.abs(scaled - thb * 100) > 1e-6) return null; // more than 2 decimal places
  return BigInt(scaled);
}

/** Converts satang back to a THB number with at most 2 decimals. */
export function toThb(satang: Satang): number {
  return Number(satang) / 100;
}

/** Integer division rounded half-up (away from zero for positive values), as used for interest posting. */
export function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator);
}

export const DAYS_IN_YEAR = 365n;

/**
 * Simple daily interest on an actual/365 basis, rounded half-up to the satang.
 * annualRateBps: annual rate in basis points (16.5% = 1650).
 */
export function dailyInterest(principal: Satang, annualRateBps: bigint, days: bigint): Satang {
  if (principal <= 0n || annualRateBps <= 0n || days <= 0n) return 0n;
  return divideRoundHalfUp(principal * annualRateBps * days, 10_000n * DAYS_IN_YEAR);
}

/** Converts a percentage like 16.5 to basis points. Returns null if it has more than 2 decimals. */
export function pctToBps(pct: number): bigint | null {
  return toSatang(pct); // same 2-decimal scaling rule: 16.5% -> 1650 bps
}
