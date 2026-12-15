import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { AuctionHouse } from '../domain/AuctionHouse.ts';
import { AuctionItem, type AuctionRecord } from '../domain/AuctionItem.ts';
import { Bid } from '../domain/Bid.ts';
import { User, type UserRecord } from '../domain/User.ts';

interface Snapshot {
  version: 1;
  users: UserRecord[];
  auctions: AuctionRecord[];
}

/** Local JSON persistence with atomic replace, so a crash never leaves half a file. */
export class JsonStore {
  constructor(private readonly file: string) {}

  load(house: AuctionHouse): boolean {
    if (!existsSync(this.file)) return false;
    const data = JSON.parse(readFileSync(this.file, 'utf8')) as Snapshot;
    for (const u of data.users) house.users.set(u.id, User.fromRecord(u));
    for (const a of data.auctions) {
      a.bidHistory = a.bidHistory.map((b) => new Bid(b.id, b.bidderId, b.amount, b.type, b.placedAt));
      house.auctions.set(a.id, new AuctionItem(a));
    }
    return true;
  }

  save(house: AuctionHouse): void {
    const data: Snapshot = {
      version: 1,
      users: [...house.users.values()].map((u) => u.toRecord()),
      auctions: [...house.auctions.values()].map((a) => a.toRecord()),
    };
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(data));
    renameSync(`${this.file}.tmp`, this.file);
  }
}
