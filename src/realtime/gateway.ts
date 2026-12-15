import type { Server, Socket } from 'socket.io';
import type { AuctionHouse, Notice } from '../domain/AuctionHouse.ts';
import { DomainError, ValidationError } from '../domain/errors.ts';
import { snapshotFor } from './views.ts';

type Ack = (reply: { ok: boolean; error?: string; code?: string; data?: unknown }) => void;

/**
 * Thin Socket.io adapter; all rules live in the domain.
 * Note: identity is whatever the user switcher selects (local demo, no authentication).
 */
export class AuctionGateway {
  constructor(private readonly io: Server, private readonly house: AuctionHouse) {
    io.on('connection', (socket) => this.#connect(socket));
    house.onChange((notices) => {
      this.#broadcastState();
      notices.forEach((n) => this.#notify(n));
    });
  }

  #connect(socket: Socket): void {
    const command = (event: string, handler: (payload: any, userId: string) => unknown) => {
      socket.on(event, (payload: unknown, ack?: Ack) => {
        try {
          const userId = socket.data.userId as string | undefined;
          if (!userId && event !== 'user:create') throw new ValidationError('Select a user first.');
          const data = handler(payload ?? {}, userId!);
          ack?.({ ok: true, data });
        } catch (error) {
          if (error instanceof DomainError) return ack?.({ ok: false, error: error.message, code: error.code });
          console.error(error);
          ack?.({ ok: false, error: 'Unexpected server error.' });
        }
      });
    };

    socket.on('identify', (userId: unknown) => {
      socket.data.userId = typeof userId === 'string' && this.house.users.has(userId) ? userId : undefined;
      // Move any active watch over to the new identity.
      for (const item of this.house.auctions.values()) {
        if (item.watchers.has(socket.id)) item.watchers.set(socket.id, socket.data.userId ?? socket.id);
      }
      this.#broadcastState();
    });
    socket.on('watch', (auctionId: unknown) => {
      this.#unwatch(socket);
      this.house.auctions.get(String(auctionId))?.watchers.set(socket.id, socket.data.userId ?? socket.id);
      this.#broadcastState();
    });
    socket.on('disconnect', () => {
      this.#unwatch(socket);
      this.#broadcastState();
    });

    command('user:create', (p) => this.house.createUser({ name: p.name, email: p.email, role: p.role, balance: p.balance }).id);
    command('listing:create', (p, me) => this.house.createListing(me, p).id);
    command('listing:publish', (p, me) => this.house.publish(me, p.auctionId));
    command('bid:place', (p, me) => this.house.placeBid(me, p.auctionId, p));
    command('bid:cancelAuto', (p, me) => this.house.cancelAutoBid(me, p.auctionId));
    command('bid:buyNow', (p, me) => this.house.buyNow(me, p.auctionId));
  }

  #unwatch(socket: Socket): void {
    for (const item of this.house.auctions.values()) item.watchers.delete(socket.id);
  }

  #broadcastState(): void {
    for (const s of this.io.sockets.sockets.values()) {
      s.emit('state', snapshotFor(this.house, s.data.userId ?? null));
    }
  }

  #notify(notice: Notice): void {
    const watchers = notice.watchersOnly && notice.auctionId ? this.house.auctions.get(notice.auctionId)?.watchers : null;
    for (const s of this.io.sockets.sockets.values()) {
      if (notice.userId && s.data.userId !== notice.userId) continue;
      if (watchers && !watchers.has(s.id)) continue;
      s.emit('notice', notice);
    }
  }
}
