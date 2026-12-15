import type { AuctionItem, ProxyBid } from './AuctionItem.ts';
import { BidType } from './enums.ts';
import type { Cents } from './money.ts';
import type { User } from './User.ts';
import type { BidLedger } from './BidLedger.ts';

/**
 * Proxy bidding. After any change, rival ceilings counter each other in single
 * minIncrement steps until nobody except the leader can afford the next step.
 */
export class AutoBidEngine {
  constructor(private readonly ledger: BidLedger, private readonly userById: (id: string) => User) {}

  run(item: AuctionItem, now: number): void {
    for (;;) {
      const next = item.minimumNextBid;
      const challenger = this.#strongest(
        item.proxies.filter((p) => p.bidderId !== item.highestBidderId && this.#ceiling(item, p) >= next),
      );
      if (!challenger) return;

      // If this step would price out a higher-priority leader proxy that can still
      // match it, the leader takes the price instead (first ceiling wins ties).
      const leader = item.highestBidderId ? item.proxyFor(item.highestBidderId) : undefined;
      let bidder = challenger;
      if (leader && this.#outranks(item, leader, challenger)) {
        const ceiling = this.#ceiling(item, leader);
        if (ceiling >= next && ceiling < next + item.pricing.minIncrement) bidder = leader;
      }
      this.ledger.commit(item, this.userById(bidder.bidderId), next, BidType.AUTO, now);
    }
  }

  /** The most a proxy can actually pay: its ceiling, capped by the wallet. */
  #ceiling(item: AuctionItem, proxy: ProxyBid): Cents {
    return Math.min(proxy.max, this.ledger.spendingPower(item, this.userById(proxy.bidderId)));
  }

  #outranks(item: AuctionItem, a: ProxyBid, b: ProxyBid): boolean {
    const diff = this.#ceiling(item, a) - this.#ceiling(item, b);
    return diff > 0 || (diff === 0 && a.seq < b.seq);
  }

  #strongest(proxies: ProxyBid[]): ProxyBid | undefined {
    return [...proxies].sort((a, b) => b.max - a.max || a.seq - b.seq)[0];
  }
}
