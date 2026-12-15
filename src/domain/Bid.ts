import type { BidType } from './enums.ts';
import type { Cents } from './money.ts';

export class Bid {
  constructor(
    readonly id: string,
    readonly bidderId: string,
    readonly amount: Cents,
    readonly type: BidType,
    readonly placedAt: number,
  ) {}
}

export interface TimerExtension {
  id: string;
  at: number;
  newEndTime: number;
}
