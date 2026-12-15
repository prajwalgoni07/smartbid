import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { AuctionHouse, type ListingInput } from '../src/domain/AuctionHouse.ts';
import { AuctionStatus, CloseOutcome, ReserveStatus, Role } from '../src/domain/enums.ts';
import { snapshotFor } from '../src/realtime/views.ts';

let now = 0;
let house: AuctionHouse;
const user = (id: string) => house.user(id);
const list = (extra: Partial<ListingInput> = {}) => house.createListing('s', {
  title: 'Test lot', description: 'A test lot', category: 'Other', imageUrl: '', startingPrice: 100_00,
  minIncrement: 10_00, durationMinutes: 2, antiSnipingEnabled: true, ...extra,
});

beforeEach(() => {
  now = 1_000_000;
  house = new AuctionHouse(() => now);
  house.createUser({ name: 'Seller', role: Role.SELLER }, 's');
  for (const id of ['aa', 'bb', 'cc']) house.createUser({ name: id, role: Role.BIDDER, balance: 1_000_00 }, id);
});

describe('bidding and wallets', () => {
  it('reserves on bid and releases on outbid', () => {
    const a = list();
    house.placeBid('aa', a.id, { amount: 100_00 });
    assert.equal(user('aa').availableBalance, 900_00);
    house.placeBid('bb', a.id, { amount: 110_00 });
    assert.equal(user('aa').availableBalance, 1_000_00);
    assert.equal(user('bb').reservedBalance, 110_00);
  });
  it('rejects low, unaffordable, seller and closed bids without moving money', () => {
    const a = list();
    assert.throws(() => house.placeBid('aa', a.id, { amount: 99_00 }), /minimum bid/);
    assert.throws(() => house.placeBid('aa', a.id, { amount: 2_000_00 }), /Insufficient/);
    assert.throws(() => house.placeBid('s', a.id, { amount: 100_00 }), /own items/);
    now += 120_000;
    assert.throws(() => house.placeBid('aa', a.id, { amount: 100_00 }), /closed/);
    assert.equal(user('aa').availableBalance, 1_000_00);
  });
});

describe('proxy bidding', () => {
  it('counters in increments up to the ceiling', () => {
    const a = list();
    house.placeBid('aa', a.id, { maxAutoBid: 200_00 });
    assert.equal(a.currentHighestBid, 100_00);
    const r = house.placeBid('bb', a.id, { amount: 150_00 });
    assert.equal(r.leading, false);
    assert.equal(a.currentHighestBid, 160_00);
    assert.equal(a.highestBidderId, 'aa');
    house.placeBid('bb', a.id, { amount: 200_00 });
    assert.equal(a.highestBidderId, 'bb');
  });
  it('resolves two ceilings, higher one winning', () => {
    const a = list();
    house.placeBid('aa', a.id, { maxAutoBid: 300_00 });
    house.placeBid('bb', a.id, { maxAutoBid: 200_00 });
    assert.equal(a.highestBidderId, 'aa');
    assert.ok(a.currentHighestBid! >= 200_00 && a.currentHighestBid! <= 210_00);
    assert.equal(user('bb').reservedBalance, 0);
  });
  it('gives ties to the earlier ceiling', () => {
    for (const max of [190_00, 200_00, 205_00]) {
      const a = list();
      house.placeBid('aa', a.id, { maxAutoBid: max });
      house.placeBid('bb', a.id, { maxAutoBid: max });
      assert.equal(a.highestBidderId, 'aa', `ceiling ${max}`);
    }
  });
  it('never exceeds the available balance', () => {
    const a = list();
    house.placeBid('aa', a.id, { maxAutoBid: 5_000_00 });
    house.placeBid('bb', a.id, { amount: 1_000_00 });
    assert.equal(a.highestBidderId, 'bb');
    assert.equal(user('aa').availableBalance, 1_000_00);
  });
});

describe('strategies, sniping and settlement', () => {
  it('hides the reserve and leaves the lot unsold when unmet', () => {
    const a = list({ reservePrice: 500_00 });
    house.placeBid('aa', a.id, { amount: 200_00 });
    assert.equal(a.strategy.reserveStatus(a.pricing), ReserveStatus.NOT_MET);
    assert.ok(!JSON.stringify(snapshotFor(house, 'aa')).includes('50000'));
    now += 120_000; house.tick();
    assert.equal(a.outcome, CloseOutcome.RESERVE_NOT_MET);
    assert.equal(user('aa').availableBalance, 1_000_00);
  });
  it('Buy Now closes, pays the seller and frees the outbid leader', () => {
    const a = list({ buyNowPrice: 400_00 });
    house.placeBid('aa', a.id, { amount: 100_00 });
    house.buyNow('bb', a.id);
    assert.equal(a.status, AuctionStatus.CLOSED);
    assert.equal(user('aa').availableBalance, 1_000_00);
    assert.equal(user('bb').availableBalance, 600_00);
    assert.equal(user('s').availableBalance, 400_00);
  });
  it('extends by 30s only inside the final 30s', () => {
    const a = list();
    const end = a.endTime;
    house.placeBid('aa', a.id, { amount: 100_00 });
    assert.equal(a.endTime, end);
    now = end - 10_000;
    house.placeBid('bb', a.id, { amount: 110_00 });
    assert.equal(a.endTime, end + 30_000);
  });
  it('settles the winner when time expires', () => {
    const a = list();
    house.placeBid('cc', a.id, { amount: 120_00 });
    now += 120_000; house.tick();
    assert.equal(a.outcome, CloseOutcome.SOLD);
    assert.equal(user('cc').reservedBalance, 0);
    assert.equal(user('s').availableBalance, 120_00);
  });
});
