import Decimal from 'decimal.js';

export const MONEY_DP = 2;

export function parseMoneyInput(raw: string): Decimal {
  let d: Decimal;
  try {
    d = new Decimal(raw);
  } catch {
    throw new Error('INVALID_AMOUNT');
  }
  if (d.isNaN() || !d.isFinite()) {
    throw new Error('INVALID_AMOUNT');
  }
  const rounded = d.toDecimalPlaces(MONEY_DP, Decimal.ROUND_HALF_UP);
  if (rounded.lte(0)) {
    throw new Error('INVALID_AMOUNT');
  }
  return rounded;
}

export function decimalToMoneyString(d: Decimal): string {
  return d.toFixed(MONEY_DP);
}

export function assertIsoCurrency(currency: string): string {
  const c = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) {
    throw new Error('INVALID_CURRENCY');
  }
  return c;
}
