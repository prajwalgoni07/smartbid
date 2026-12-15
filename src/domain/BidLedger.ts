import type { AuctionItem } from './AuctionItem.ts';
import type { Bid } from './Bid.ts';
import type { BidType } from './enums.ts';
import type { Cents } from './money.ts';
import type { User } from './User.ts';

/**
 * The only place that moves money for bids. Invariant: exactly the current leader
 * of each active auction has `currentHighestBid` reserved for it.
 * Every method is synchronous, so each operation is atomic on Node's event loop.
 */
export class BidLedger {
  constructor(private readonly userById: (id: string) => User) {}

  /** Available balance, plus whatever is already held for this user on this lot. */
  spendingPower(item: AuctionItem, user: User): Cents {
    return user.availableBalance + (item.highestBidderId === user.id ? item.currentHighestBid! : 0);
  }

  commit(item: AuctionItem, bidder: User, amount: Cents, type: BidType, now: number): Bid {
    const previous = item.topBid;
    const holder = previous ? this.userById(previous.bidderId) : null;
    if (holder && previous) holder.release(previous.amount);
    try {
      bidder.reserve(amount);
    } catch (error) {
      if (holder && previous) holder.reserve(previous.amount); // roll back
      throw error;
    }
    return item.recordBid(bidder.id, amount, type, now);
  }
}
