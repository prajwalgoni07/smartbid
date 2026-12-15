import { ReserveStatus } from './enums.ts';
import { BidTooLowError, ValidationError } from './errors.ts';
import { formatMoney, type Cents } from './money.ts';

export interface PricingState {
  startingPrice: Cents;
  minIncrement: Cents;
  currentHighestBid: Cents | null;
}

export interface StrategyConfig {
  reservePrice: Cents | null;
  buyNowPrice: Cents | null;
}

export interface BidValidationStrategy {
  readonly labels: string[];
  minimumBid(state: PricingState): Cents;
  validate(state: PricingState, amount: Cents): void;
  /** Public reserve indicator. The secret amount itself is never part of this. */
  reserveStatus(state: PricingState): ReserveStatus | null;
  /** Whether a winning amount actually completes a sale when the clock runs out. */
  isSaleBinding(amount: Cents): boolean;
  /** Price for an instant purchase, or null when not on offer. */
  buyNowQuote(state: PricingState): Cents | null;
  config(): StrategyConfig;
}

export class StandardBidStrategy implements BidValidationStrategy {
  get labels(): string[] { return ['Standard']; }

  minimumBid(s: PricingState): Cents {
    return s.currentHighestBid === null ? s.startingPrice : s.currentHighestBid + s.minIncrement;
  }

  validate(s: PricingState, amount: Cents): void {
    const min = this.minimumBid(s);
    if (amount < min) throw new BidTooLowError(`Bid too low. The minimum bid is ${formatMoney(min)}.`);
  }

  reserveStatus(_s: PricingState): ReserveStatus | null { return null; }
  isSaleBinding(_amount: Cents): boolean { return true; }
  buyNowQuote(_s: PricingState): Cents | null { return null; }
  config(): StrategyConfig { return { reservePrice: null, buyNowPrice: null }; }
}

export class ReservePriceBidStrategy extends StandardBidStrategy {
  readonly #reserve: Cents;
  constructor(reservePrice: Cents) {
    super();
    this.#reserve = reservePrice;
  }
  override get labels(): string[] { return ['Reserve']; }
  override reserveStatus(s: PricingState): ReserveStatus {
    return s.currentHighestBid !== null && s.currentHighestBid >= this.#reserve
      ? ReserveStatus.MET : ReserveStatus.NOT_MET;
  }
  override isSaleBinding(amount: Cents): boolean { return amount >= this.#reserve; }
  override config(): StrategyConfig { return { reservePrice: this.#reserve, buyNowPrice: null }; }
}

/** Decorator: adds instant purchase on top of any other bidding strategy. */
export class BuyNowStrategy implements BidValidationStrategy {
  constructor(private readonly base: BidValidationStrategy, private readonly price: Cents) {}
  get labels(): string[] { return [...this.base.labels, 'Buy Now']; }
  minimumBid(s: PricingState) { return this.base.minimumBid(s); }
  validate(s: PricingState, amount: Cents) { this.base.validate(s, amount); }
  reserveStatus(s: PricingState) { return this.base.reserveStatus(s); }
  isSaleBinding(amount: Cents) { return this.base.isSaleBinding(amount); }
  /** Withdrawn once bidding reaches the Buy Now price. */
  buyNowQuote(s: PricingState): Cents | null {
    return s.currentHighestBid === null || s.currentHighestBid < this.price ? this.price : null;
  }
  config(): StrategyConfig { return { ...this.base.config(), buyNowPrice: this.price }; }
}

export function createStrategy(cfg: StrategyConfig, startingPrice?: Cents): BidValidationStrategy {
  if (startingPrice !== undefined) {
    if (cfg.reservePrice !== null && cfg.reservePrice < startingPrice) {
      throw new ValidationError('Reserve price cannot be below the starting price.');
    }
    if (cfg.buyNowPrice !== null && cfg.buyNowPrice <= startingPrice) {
      throw new ValidationError('Buy Now price must be above the starting price.');
    }
    if (cfg.buyNowPrice !== null && cfg.reservePrice !== null && cfg.buyNowPrice < cfg.reservePrice) {
      throw new ValidationError('Buy Now price cannot be below the reserve price.');
    }
  }
  const base = cfg.reservePrice === null ? new StandardBidStrategy() : new ReservePriceBidStrategy(cfg.reservePrice);
  return cfg.buyNowPrice === null ? base : new BuyNowStrategy(base, cfg.buyNowPrice);
}
