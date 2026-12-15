/** Base class for every expected business-rule failure. The message is safe to show to users. */
export class DomainError extends Error {
  constructor(message: string, readonly code: string = 'DOMAIN_ERROR') {
    super(message);
    this.name = new.target.name;
  }
}
export class ValidationError extends DomainError {
  constructor(message: string) { super(message, 'VALIDATION'); }
}
export class NotFoundError extends DomainError {
  constructor(what: string) { super(`${what} not found.`, 'NOT_FOUND'); }
}
export class NotAllowedError extends DomainError {
  constructor(message: string) { super(message, 'NOT_ALLOWED'); }
}
export class BidTooLowError extends DomainError {
  constructor(message: string) { super(message, 'BID_TOO_LOW'); }
}
export class InsufficientFundsError extends DomainError {
  constructor(message: string) { super(message, 'INSUFFICIENT_FUNDS'); }
}
export class AuctionClosedError extends DomainError {
  constructor(message = 'This auction is closed.') { super(message, 'AUCTION_CLOSED'); }
}
