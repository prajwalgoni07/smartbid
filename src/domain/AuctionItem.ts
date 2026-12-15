import { randomUUID } from 'node:crypto';
import { Bid, type TimerExtension } from './Bid.ts';
import { AuctionStatus, BidType, CloseOutcome } from './enums.ts';
import { AuctionClosedError, NotAllowedError } from './errors.ts';
import type { Cents } from './money.ts';
import { createStrategy, type BidValidationStrategy, type PricingState, type StrategyConfig } from './strategies.ts';

export const SNIPE_WINDOW_MS = 30_000;
export const SNIPE_EXTENSION_MS = 30_000;

export interface ProxyBid {
  bidderId: string;
  max: Cents;
  /** Registration order; the earlier ceiling wins ties. */
  seq: number;
}

export interface AuctionRecord {
  id: string;
  title: string;
  description: string;
  category: string;
  imageUrl: string;
  sellerId: string;
  startingPrice: Cents;
  minIncrement: Cents;
  durationMs: number;
  endTime: number;
  status: AuctionStatus;
  antiSnipingEnabled: boolean;
  strategy: StrategyConfig;
  bidHistory: Bid[];
  extensions: TimerExtension[];
  proxies: ProxyBid[];
  outcome: CloseOutcome | null;
  closedAt: number | null;
  createdAt: number;
}

export type NewAuction = Omit<AuctionRecord,
  'endTime' | 'status' | 'bidHistory' | 'extensions' | 'proxies' | 'outcome' | 'closedAt'>;

export class AuctionItem {
  readonly strategy: BidValidationStrategy;
  /** Live watcher socket ids. Runtime only, never persisted. */
  readonly watchers = new Map<string, string>();
  readonly #data: AuctionRecord;

  constructor(record: AuctionRecord) {
    this.#data = record;
    this.strategy = createStrategy(record.strategy);
  }

  static draft(input: NewAuction): AuctionItem {
    createStrategy(input.strategy, input.startingPrice); // validates the price combination
    return new AuctionItem({
      ...input, endTime: 0, status: AuctionStatus.DRAFT, bidHistory: [], extensions: [],
      proxies: [], outcome: null, closedAt: null,
    });
  }

  get id() { return this.#data.id; }
  get title() { return this.#data.title; }
  get sellerId() { return this.#data.sellerId; }
  get status() { return this.#data.status; }
  get endTime() { return this.#data.endTime; }
  get outcome() { return this.#data.outcome; }
  get bidHistory(): readonly Bid[] { return this.#data.bidHistory; }
  get proxies(): readonly ProxyBid[] { return this.#data.proxies; }
  get topBid(): Bid | null { return this.#data.bidHistory.at(-1) ?? null; }
  get currentHighestBid(): Cents | null { return this.topBid?.amount ?? null; }
  get highestBidderId(): string | null { return this.topBid?.bidderId ?? null; }
  get minimumNextBid(): Cents { return this.strategy.minimumBid(this.pricing); }
  get buyNowQuote(): Cents | null { return this.strategy.buyNowQuote(this.pricing); }

  get pricing(): PricingState {
    return {
      startingPrice: this.#data.startingPrice,
      minIncrement: this.#data.minIncrement,
      currentHighestBid: this.currentHighestBid,
    };
  }

  publish(now: number): void {
    if (this.status !== AuctionStatus.DRAFT) throw new NotAllowedError('Only drafts can be published.');
    this.#data.status = AuctionStatus.ACTIVE;
    this.#data.endTime = now + this.#data.durationMs;
  }

  isExpired(now: number): boolean {
    return this.status === AuctionStatus.ACTIVE && now >= this.#data.endTime;
  }

  assertOpen(now: number): void {
    if (this.status === AuctionStatus.DRAFT) throw new NotAllowedError('This auction is not live yet.');
    if (this.status === AuctionStatus.CLOSED || this.isExpired(now)) throw new AuctionClosedError();
  }

  recordBid(bidderId: string, amount: Cents, type: BidType, now: number): Bid {
    const bid = new Bid(randomUUID(), bidderId, amount, type, now);
    this.#data.bidHistory.push(bid);
    return bid;
  }

  proxyFor(bidderId: string): ProxyBid | undefined {
    return this.#data.proxies.find((p) => p.bidderId === bidderId);
  }

  setProxy(bidderId: string, max: Cents): void {
    const existing = this.proxyFor(bidderId);
    if (existing?.max === max) return;
    const seq = 1 + Math.max(0, ...this.#data.proxies.map((p) => p.seq));
    this.removeProxy(bidderId);
    this.#data.proxies.push({ bidderId, max, seq });
  }

  removeProxy(bidderId: string): void {
    this.#data.proxies = this.#data.proxies.filter((p) => p.bidderId !== bidderId);
  }

  /** Anti-sniping: a bid inside the final window pushes the deadline out. */
  extendIfSniped(now: number): boolean {
    if (!this.#data.antiSnipingEnabled || this.#data.endTime - now > SNIPE_WINDOW_MS) return false;
    this.#data.endTime += SNIPE_EXTENSION_MS;
    this.#data.extensions.push({ id: randomUUID(), at: now, newEndTime: this.#data.endTime });
    return true;
  }

  close(outcome: CloseOutcome, now: number): void {
    this.#data.status = AuctionStatus.CLOSED;
    this.#data.outcome = outcome;
    this.#data.closedAt = now;
    this.#data.endTime = Math.min(this.#data.endTime, now);
    this.#data.proxies = [];
  }

  toRecord(): AuctionRecord {
    return this.#data;
  }
}
