import { randomUUID } from 'node:crypto';
import { AuctionItem } from './AuctionItem.ts';
import { AutoBidEngine } from './AutoBidEngine.ts';
import { BidLedger } from './BidLedger.ts';
import { AuctionStatus, BidType, CloseOutcome, Role } from './enums.ts';
import {
  BidTooLowError, InsufficientFundsError, NotAllowedError, NotFoundError, ValidationError,
} from './errors.ts';
import { assertAmount, formatMoney, type Cents } from './money.ts';
import { Bidder, Seller, User } from './User.ts';

export const DURATIONS_MIN = [1, 2, 5, 15];
export const CATEGORIES = ['Watches', 'Cameras', 'Sneakers', 'Art', 'Furniture', 'Electronics', 'Other'];

export interface Notice {
  kind: 'info' | 'success' | 'warning' | 'extension';
  message: string;
  auctionId?: string;
  /** Deliver to one user; otherwise to everyone (or watchers when watchersOnly). */
  userId?: string;
  watchersOnly?: boolean;
}

export interface ListingInput {
  title: string;
  description: string;
  category: string;
  imageUrl: string;
  startingPrice: Cents;
  minIncrement: Cents;
  durationMinutes: number;
  reservePrice?: Cents | null;
  buyNowPrice?: Cents | null;
  antiSnipingEnabled: boolean;
  asDraft?: boolean;
}

export interface BidInput {
  amount?: Cents | null;
  maxAutoBid?: Cents | null;
}

/** Application service: the single entry point for every auction rule. */
export class AuctionHouse {
  readonly users = new Map<string, User>();
  readonly auctions = new Map<string, AuctionItem>();
  readonly ledger: BidLedger;
  readonly #autoBidder: AutoBidEngine;
  #listeners: Array<(notices: Notice[]) => void> = [];

  constructor(private readonly clock: () => number = Date.now) {
    const find = (id: string) => this.user(id);
    this.ledger = new BidLedger(find);
    this.#autoBidder = new AutoBidEngine(this.ledger, find);
  }

  now(): number { return this.clock(); }
  onChange(listener: (notices: Notice[]) => void): void { this.#listeners.push(listener); }
  #changed(notices: Notice[]): void { this.#listeners.forEach((l) => l(notices)); }

  user(id: string): User {
    const user = this.users.get(id);
    if (!user) throw new NotFoundError('User');
    return user;
  }

  auction(id: string): AuctionItem {
    const item = this.auctions.get(id);
    if (!item) throw new NotFoundError('Auction');
    return item;
  }

  createUser(input: { name: string; email?: string; role: Role; balance?: Cents }, id: string = randomUUID()): User {
    const name = text(input.name, 'Name', 2, 40);
    const email = (input.email?.trim() || `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@smartbid.test`).slice(0, 80);
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new ValidationError('Email address is not valid.');
    if (!Object.values(Role).includes(input.role)) throw new ValidationError('Role must be BIDDER or SELLER.');
    const balance = assertAmount(input.balance ?? (input.role === Role.BIDDER ? 5_000_00 : 0), 'Balance', 0);
    const Type = input.role === Role.SELLER ? Seller : Bidder;
    const user = new Type(id, name, email, balance);
    this.users.set(user.id, user);
    this.#changed([{ kind: 'info', message: `${name} joined as a ${input.role.toLowerCase()}.` }]);
    return user;
  }

  createListing(sellerId: string, input: ListingInput): AuctionItem {
    const seller = this.user(sellerId);
    if (!seller.canList()) throw new NotAllowedError('Only seller accounts can list items. Switch to a seller.');
    if (!DURATIONS_MIN.includes(input.durationMinutes)) throw new ValidationError('Choose a duration of 1, 2, 5 or 15 minutes.');
    if (!CATEGORIES.includes(input.category)) throw new ValidationError('Choose a valid category.');
    const imageUrl = String(input.imageUrl ?? '').trim().slice(0, 500);
    if (imageUrl && !/^(https?:\/\/|\/img\/)/i.test(imageUrl)) throw new ValidationError('Image URL must start with http:// or https://.');

    const now = this.now();
    const item = AuctionItem.draft({
      id: randomUUID(),
      title: text(input.title, 'Title', 3, 80),
      description: text(input.description, 'Description', 3, 600),
      category: input.category,
      imageUrl,
      sellerId,
      startingPrice: assertAmount(input.startingPrice, 'Starting price', 100),
      minIncrement: assertAmount(input.minIncrement, 'Minimum increment', 100),
      durationMs: input.durationMinutes * 60_000,
      antiSnipingEnabled: Boolean(input.antiSnipingEnabled),
      strategy: {
        reservePrice: input.reservePrice == null ? null : assertAmount(input.reservePrice, 'Reserve price', 100),
        buyNowPrice: input.buyNowPrice == null ? null : assertAmount(input.buyNowPrice, 'Buy Now price', 100),
      },
      createdAt: now,
    });
    if (!input.asDraft) item.publish(now);
    this.auctions.set(item.id, item);
    this.#changed([input.asDraft
      ? { kind: 'info', message: `Draft saved: ${item.title}`, userId: sellerId }
      : { kind: 'info', message: `New lot listed: ${item.title}`, auctionId: item.id }]);
    return item;
  }

  publish(sellerId: string, auctionId: string): void {
    const item = this.auction(auctionId);
    if (item.sellerId !== sellerId) throw new NotAllowedError('Only the seller can publish this draft.');
    item.publish(this.now());
    this.#changed([{ kind: 'info', message: `New lot listed: ${item.title}`, auctionId }]);
  }

  /** Manual bid, auto-bid ceiling, or both. Everything is validated before anything changes. */
  placeBid(userId: string, auctionId: string, input: BidInput): { leading: boolean; message: string } {
    const bidder = this.user(userId);
    const item = this.auction(auctionId);
    const now = this.now();
    this.#closeIfExpired(item, now);
    this.#assertMayBuy(bidder, item);
    item.assertOpen(now);

    const amount = input.amount == null ? null : assertAmount(input.amount, 'Bid amount');
    const max = input.maxAutoBid == null ? null : assertAmount(input.maxAutoBid, 'Auto-bid ceiling');
    if (amount === null && max === null) throw new ValidationError('Enter a bid amount or an auto-bid ceiling.');

    const leading = item.highestBidderId === userId;
    const power = this.ledger.spendingPower(item, bidder);

    if (amount !== null) {
      if (leading) throw new NotAllowedError('You are already the leading bidder. Raise your auto-bid ceiling instead.');
      item.strategy.validate(item.pricing, amount);
      if (amount > power) {
        throw new InsufficientFundsError(`Insufficient balance: you have ${formatMoney(power)} available.`);
      }
    }
    if (max !== null) {
      const floor = amount ?? (leading ? item.currentHighestBid! : item.minimumNextBid);
      if (max < floor) throw new BidTooLowError(`Auto-bid ceiling must be at least ${formatMoney(floor)}.`);
      if (!leading && floor > power) {
        throw new InsufficientFundsError(`Insufficient balance: you have ${formatMoney(power)} available.`);
      }
    }

    const bidsBefore = item.bidHistory.length;
    const previousLeader = item.highestBidderId;
    if (max !== null) item.setProxy(userId, max);
    if (amount !== null) this.ledger.commit(item, bidder, amount, BidType.MANUAL, now);
    this.#autoBidder.run(item, now);

    const newBids = item.bidHistory.slice(bidsBefore);
    const notices: Notice[] = [];
    if (newBids.length) {
      const leaderId = item.highestBidderId!;
      const displaced = new Set([previousLeader, userId, ...newBids.map((b) => b.bidderId)]);
      displaced.delete(leaderId);
      displaced.delete(null);
      for (const id of displaced) {
        notices.push({ kind: 'warning', userId: id!, auctionId, message: `You've been outbid on ${item.title}. Held funds are back in your wallet.` });
      }
      notices.push({
        kind: 'info', auctionId,
        message: `${this.user(leaderId).name} leads ${item.title} at ${formatMoney(item.currentHighestBid!)}`,
      });
      if (item.extendIfSniped(now)) {
        notices.push({ kind: 'extension', auctionId, watchersOnly: true, message: `Timer Extended (+30s): ${item.title}` });
      }
    }
    this.#changed(notices);

    const winning = item.highestBidderId === userId;
    return {
      leading: winning,
      message: winning
        ? (newBids.length ? `You're leading at ${formatMoney(item.currentHighestBid!)}.` : 'Auto-bid ceiling saved.')
        : `Outbid instantly by a rival auto-bid. Current bid is ${formatMoney(item.currentHighestBid!)}.`,
    };
  }

  cancelAutoBid(userId: string, auctionId: string): void {
    const item = this.auction(auctionId);
    item.assertOpen(this.now());
    item.removeProxy(userId);
    this.#changed([]);
  }

  buyNow(userId: string, auctionId: string): void {
    const buyer = this.user(userId);
    const item = this.auction(auctionId);
    const now = this.now();
    this.#closeIfExpired(item, now);
    this.#assertMayBuy(buyer, item);
    item.assertOpen(now);
    const price = item.buyNowQuote;
    if (price === null) throw new NotAllowedError('Buy Now is not available for this lot.');

    const previousLeader = item.highestBidderId;
    this.ledger.commit(item, buyer, price, BidType.BUY_NOW, now);
    this.#settle(item, CloseOutcome.SOLD, now);

    const notices: Notice[] = [
      { kind: 'success', auctionId, message: `${buyer.name} bought ${item.title} for ${formatMoney(price)}` },
    ];
    if (previousLeader && previousLeader !== userId) {
      notices.push({ kind: 'warning', userId: previousLeader, auctionId, message: `${item.title} was bought outright. Your held funds were released.` });
    }
    this.#changed(notices);
  }

  /** Called on a server interval: closes expired lots and finalises winners. */
  tick(): void {
    const now = this.now();
    const notices: Notice[] = [];
    for (const item of this.auctions.values()) {
      if (item.isExpired(now)) notices.push(...this.#finalize(item, now));
    }
    if (notices.length) this.#changed(notices);
  }

  #closeIfExpired(item: AuctionItem, now: number): void {
    if (item.isExpired(now)) this.#changed(this.#finalize(item, now));
  }

  #finalize(item: AuctionItem, now: number): Notice[] {
    const top = item.topBid;
    const outcome = !top ? CloseOutcome.NO_BIDS
      : item.strategy.isSaleBinding(top.amount) ? CloseOutcome.SOLD : CloseOutcome.RESERVE_NOT_MET;
    this.#settle(item, outcome, now);
    if (outcome === CloseOutcome.SOLD) {
      return [
        { kind: 'info', auctionId: item.id, message: `Sold: ${item.title} for ${formatMoney(top!.amount)} to ${this.user(top!.bidderId).name}` },
        { kind: 'success', auctionId: item.id, userId: top!.bidderId, message: `You won ${item.title}!` },
      ];
    }
    const why = outcome === CloseOutcome.NO_BIDS ? 'no bids' : 'reserve not met';
    return [{ kind: 'info', auctionId: item.id, message: `Closed unsold (${why}): ${item.title}` }];
  }

  #settle(item: AuctionItem, outcome: CloseOutcome, now: number): void {
    const top = item.topBid;
    if (top) {
      const winner = this.user(top.bidderId);
      if (outcome === CloseOutcome.SOLD) {
        winner.capture(top.amount);
        this.user(item.sellerId).credit(top.amount);
      } else {
        winner.release(top.amount);
      }
    }
    item.close(outcome, now);
  }

  #assertMayBuy(user: User, item: AuctionItem): void {
    if (item.sellerId === user.id) throw new NotAllowedError('Sellers cannot bid on their own items.');
    if (!user.canBid()) throw new NotAllowedError('Seller accounts cannot bid. Switch to a bidder.');
    if (item.status === AuctionStatus.DRAFT) throw new NotAllowedError('This auction is not live yet.');
  }
}

function text(value: unknown, field: string, min: number, max: number): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (s.length < min || s.length > max) throw new ValidationError(`${field} must be ${min}-${max} characters.`);
  return s;
}
