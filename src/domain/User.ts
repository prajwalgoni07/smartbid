import { Role } from './enums.ts';
import { InsufficientFundsError, ValidationError } from './errors.ts';
import { formatMoney, type Cents } from './money.ts';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: Role;
  availableBalance: Cents;
  reservedBalance: Cents;
}

/** Encapsulates identity and wallet. Balances change only through the methods below. */
export abstract class User {
  #available: Cents;
  #reserved: Cents;

  protected constructor(
    readonly id: string,
    readonly name: string,
    readonly email: string,
    available: Cents,
    reserved: Cents,
  ) {
    this.#available = available;
    this.#reserved = reserved;
  }

  abstract readonly role: Role;
  abstract canBid(): boolean;
  abstract canList(): boolean;

  get availableBalance(): Cents { return this.#available; }
  get reservedBalance(): Cents { return this.#reserved; }

  /** Move funds from available to reserved (held against a leading bid). */
  reserve(amount: Cents): void {
    if (amount > this.#available) {
      throw new InsufficientFundsError(
        `Insufficient balance: ${formatMoney(amount)} needed, ${formatMoney(this.#available)} available.`,
      );
    }
    this.#available -= amount;
    this.#reserved += amount;
  }

  /** Return held funds to the wallet (outbid, or reserve price not met). */
  release(amount: Cents): void {
    this.#assertHeld(amount);
    this.#reserved -= amount;
    this.#available += amount;
  }

  /** Spend held funds (auction won). */
  capture(amount: Cents): void {
    this.#assertHeld(amount);
    this.#reserved -= amount;
  }

  /** Receive sale proceeds. */
  credit(amount: Cents): void {
    this.#available += amount;
  }

  #assertHeld(amount: Cents): void {
    if (amount > this.#reserved) throw new ValidationError('Ledger error: amount exceeds reserved funds.');
  }

  toRecord(): UserRecord {
    return {
      id: this.id, name: this.name, email: this.email, role: this.role,
      availableBalance: this.#available, reservedBalance: this.#reserved,
    };
  }

  static fromRecord(r: UserRecord): User {
    const Type = r.role === Role.SELLER ? Seller : Bidder;
    return new Type(r.id, r.name, r.email, r.availableBalance, r.reservedBalance);
  }
}

export class Bidder extends User {
  readonly role = Role.BIDDER;
  constructor(id: string, name: string, email: string, available: Cents, reserved: Cents = 0) {
    super(id, name, email, available, reserved);
  }
  canBid(): boolean { return true; }
  canList(): boolean { return false; }
}

export class Seller extends User {
  readonly role = Role.SELLER;
  constructor(id: string, name: string, email: string, available: Cents, reserved: Cents = 0) {
    super(id, name, email, available, reserved);
  }
  canBid(): boolean { return false; }
  canList(): boolean { return true; }
}
