# SmartBid: Smart Online Auction System

Real-time auction app: live bidding over WebSockets, proxy (auto) bidding, reserve prices,
Buy-It-Now, anti-sniping, and local JSON persistence. Dark-mode UI.

## Project structure

```
smartbid/
├── package.json · tsconfig.json · .gitignore · README.md
├── src/
│   ├── server.ts                    # Express + Socket.io bootstrap, settlement interval
│   ├── domain/                      # All business rules (no I/O)
│   │   ├── enums.ts                 # Role, AuctionStatus, BidType, ReserveStatus, CloseOutcome
│   │   ├── errors.ts                # DomainError hierarchy with stable error codes
│   │   ├── money.ts                 # Integer-cent amounts, validation, formatting
│   │   ├── User.ts                  # abstract User → Bidder, Seller; wallet encapsulation
│   │   ├── Bid.ts                   # Bid entity, timer-extension record
│   │   ├── strategies.ts            # BidValidationStrategy: Standard, ReservePrice, BuyNow (decorator)
│   │   ├── AuctionItem.ts           # Lot aggregate: bids, proxies, anti-sniping, close
│   │   ├── BidLedger.ts             # Atomic reserve/release of funds
│   │   ├── AutoBidEngine.ts         # Proxy bidding resolution
│   │   └── AuctionHouse.ts          # Application service: every rule enters here
│   ├── persistence/
│   │   ├── JsonStore.ts             # Atomic JSON snapshot (write temp, then rename)
│   │   └── seed.ts                  # Pre-seeded seller, bidders, sample lots
│   └── realtime/
│       ├── gateway.ts               # Socket.io adapter, per-viewer broadcasts
│       └── views.ts                 # Privacy boundary: what each viewer may see
├── public/
│   ├── index.html
│   ├── css/styles.css
│   ├── js/                          # app.js, store.js, market.js, room.js, forms.js, util.js
│   └── img/                         # Lot images (SVG)
└── tests/auction.test.ts            # Domain rule tests (node:test)
```

## Install and run

Requires Node.js 18 or newer (developed on Node 22).

```bash
cd smartbid
npm install
npm start            # http://localhost:3000
```

Other commands:

```bash
npm test             # 10 domain-rule tests
npm run typecheck    # strict TypeScript check
npm run dev          # restart on file changes
npm run reset        # delete data/db.json and return to seed data
PORT=4000 npm start  # different port
```

Data lives in `data/db.json`. It survives restarts. Use `npm run reset` for a clean start.

## Two-minute multi-tab test guide

Open **four browser windows** side by side at `http://localhost:3000`. The top-right
dropdown is the active user, and each tab keeps its own user (so you can act as
different people at once). Open a tab with `?as=maya` to pre-select a user.

| Tab | Start as | Role |
|---|---|---|
| 1 | Aria Gallery | Seller: lists items |
| 2 | Maya | Bidder ($10,000) |
| 3 | Liam | Bidder ($7,500) |
| 4 | Sofia | Bidder ($5,000) |

**0:00 · Simultaneous bidding (tabs 2 and 3)**
1. In tab 2, open the *Emerald Field* lot, the one with an existing bid from Maya.
2. In tab 3, open the same lot and bid with a quick button (`+$50`).
3. Both tabs update at once. The feed, price, leader badge and wallet change without a refresh.
   Maya's wallet shows her funds returned when she is outbid.

**0:30 · Proxy auto-bid (tab 2, then tab 3)**
1. Maya enters an **Auto-Bid Max Ceiling** of $2,000 on *Meridian Chronograph*.
2. Liam bids $900 manually. Maya's proxy counter-bids in $25 steps and takes the lead
   at $925. Watch the feed show `Auto-bid` entries, and see the ceiling stays private (only Maya sees it).
3. Liam tries to bid below the minimum. The error shows the exact minimum.

**0:55 · Reserve price (tab 4)**
1. In tab 1 (Aria), *List an Item*: strategy **Reserve Price**, reserve $300, 1-minute duration. Publish.
2. The reserve badge reads **Reserve Not Met**. The secret reserve amount is never shown.
3. Sofia bids past $300. The badge flips to **Reserve Met** for everyone.

**1:20 · Anti-sniping (any bidder tab)**
1. Open a lot with anti-sniping on, and wait until fewer than 30 seconds remain.
2. Place a bid. The clock jumps by 30 seconds, the room flashes amber, and watchers
   get a "Timer Extended (+30s)" alert.

**1:50 · Settlement**
1. Let a short lot expire. The winner gets a "You won" notice, the seller's wallet is credited, and the lot shows **Closed**.
2. Restart the server (`Ctrl+C`, then `npm start`) and reload. The lots, bids and balances remain.

## Business rules enforced by the server

- Sellers cannot bid on their own items, and bidders cannot list items.
- Bids below the minimum, above the wallet balance, or on closed lots are rejected with a clear message.
- Funds are reserved when a bid lands and released when the bidder is outbid, so a wallet can never go negative.
- A proxy ceiling is limited by the bidder's available balance.
- Auctions close automatically by a server interval. The highest bid wins only if it meets the reserve.
- Buy-It-Now closes the lot instantly and pays the seller.

## Notes

- Identity is chosen from the user switcher. There is no login, which is appropriate for a local demo.
- The lot images are bundled SVG illustrations. You can also paste any `https://` image URL when listing.
- The UI loads the Space Grotesk and Inter fonts from Google Fonts. Offline, it falls back to system fonts.
