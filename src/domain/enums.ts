export enum Role { BIDDER = 'BIDDER', SELLER = 'SELLER' }

export enum AuctionStatus { DRAFT = 'DRAFT', ACTIVE = 'ACTIVE', CLOSED = 'CLOSED' }

export enum BidType { MANUAL = 'MANUAL', AUTO = 'AUTO', BUY_NOW = 'BUY_NOW' }

export enum ReserveStatus { MET = 'MET', NOT_MET = 'NOT_MET' }

export enum CloseOutcome { SOLD = 'SOLD', NO_BIDS = 'NO_BIDS', RESERVE_NOT_MET = 'RESERVE_NOT_MET' }
