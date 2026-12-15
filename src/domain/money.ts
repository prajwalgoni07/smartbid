import { ValidationError } from './errors.ts';

/** All money is held as integer cents to avoid floating point drift. */
export type Cents = number;

export const MAX_AMOUNT: Cents = 100_000_00;

export function assertAmount(value: unknown, field: string, min: Cents = 1): Cents {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new ValidationError(`${field} must be a valid amount.`);
  }
  if (value < min) throw new ValidationError(`${field} must be at least ${formatMoney(min)}.`);
  if (value > MAX_AMOUNT) throw new ValidationError(`${field} cannot exceed ${formatMoney(MAX_AMOUNT)}.`);
  return value;
}

export function formatMoney(cents: Cents): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
