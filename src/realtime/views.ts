import type { AuctionHouse } from '../domain/AuctionHouse.ts';
import { CATEGORIES, DURATIONS_MIN } from '../domain/AuctionHouse.ts';
import type { AuctionItem } from '../domain/AuctionItem.ts';
import { AuctionStatus } from '../domain/enums.ts';

/**
 * Per-viewer projection. This is the privacy boundary: reserve prices, other
 * people's auto-bid ceilings, balances and emails never leave the server.
 */
export function snapshotFor(house: AuctionHouse, viewerId: string | null) {
  const viewer = viewerId ? house.users.get(viewerId) ?? null : null;
  const nameOf = (id: string | null) => (id ? house.users.get(id)?.name ?? 'Unknown' : null);

  const auction = (a: AuctionItem) => {
    const r = a.toRecord();
    const bids = a.bidHistory;
    const feed = [
      ...bids.slice(-60).map((b) => ({ id: b.id, type: b.type as string, at: b.placedAt, bidderId: b.bidderId, bidderName: nameOf(b.bidderId), amount: b.amount })),
      ...r.extensions.slice(-20).map((e) => ({ id: e.id, type: 'EXTENSION', at: e.at, bidderId: null, bidderName: null, amount: null })),
    ];
    // Stable sort keeps same-millisecond auto-bid steps in order.
    feed.sort((x, y) => x.at - y.at);
    return {
      id: a.id, title: r.title, description: r.description, category: r.category, imageUrl: r.imageUrl,
      sellerId: r.sellerId, sellerName: nameOf(r.sellerId),
      startingPrice: r.startingPrice, minIncrement: r.minIncrement,
      currentHighestBid: a.currentHighestBid, highestBidderId: a.highestBidderId, highestBidderName: nameOf(a.highestBidderId),
      minimumNextBid: a.minimumNextBid, buyNowPrice: a.buyNowQuote,
      reserveStatus: a.strategy.reserveStatus(a.pricing), strategies: a.strategy.labels,
      status: a.status, outcome: a.outcome, endTime: r.endTime, createdAt: r.createdAt,
      antiSnipingEnabled: r.antiSnipingEnabled, extensionCount: r.extensions.length,
      bidCount: bids.length, autoBidActive: a.proxies.length > 0,
      watchers: new Set(a.watchers.values()).size,
      myMaxAutoBid: viewer ? a.proxyFor(viewer.id)?.max ?? null : null,
      feed: feed.reverse(),
    };
  };

  return {
    serverTime: house.now(),
    categories: CATEGORIES,
    durations: DURATIONS_MIN,
    me: viewer?.toRecord() ?? null,
    users: [...house.users.values()].map((u) => ({ id: u.id, name: u.name, role: u.role })),
    auctions: [...house.auctions.values()]
      .filter((a) => a.status !== AuctionStatus.DRAFT || a.sellerId === viewer?.id)
      .map(auction),
  };
}
