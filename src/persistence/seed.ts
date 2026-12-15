import { AuctionHouse } from '../domain/AuctionHouse.ts';
import { AuctionItem } from '../domain/AuctionItem.ts';
import { Role } from '../domain/enums.ts';

export function seed(house: AuctionHouse): void {
  house.createUser({ name: 'Aria Gallery', role: Role.SELLER, balance: 0 }, 'seller-aria');
  house.createUser({ name: 'Maya', role: Role.BIDDER, balance: 10_000_00 }, 'maya');
  house.createUser({ name: 'Liam', role: Role.BIDDER, balance: 7_500_00 }, 'liam');
  house.createUser({ name: 'Sofia', role: Role.BIDDER, balance: 5_000_00 }, 'sofia');

  const now = house.now();
  type Lot = [string, string, string, string, number, number, number, number | null, number | null, boolean];
  // id, title, category, description, start $, increment $, minutes, reserve $, buy-now $, anti-snipe
  const lots: Lot[] = [
    ['watch', 'Meridian Automatic Chronograph', 'Watches', 'Self-winding chronograph with a sunburst dial and sapphire crystal. Serviced this year.', 850, 25, 60, 1400, 2600, true],
    ['camera', 'Vintage Rangefinder, 50mm f/2', 'Cameras', 'Fully mechanical rangefinder with a clean, haze-free lens and leather case.', 320, 10, 8, null, null, true],
    ['sneaker', 'Court Runner "Lime Volt" — US 10', 'Sneakers', 'Unworn, original box. Limited colourway.', 180, 10, 25, null, 520, false],
    ['art', 'Emerald Field, Original Canvas', 'Art', 'Abstract acrylic on linen, 90 × 120 cm, signed on reverse.', 600, 50, 180, 1100, null, true],
    ['chair', 'Mid-century Lounge Chair', 'Furniture', 'Moulded walnut shell with full-grain leather cushions.', 450, 25, 1440, null, 1500, true],
    ['console', 'Modular Analog Synthesizer', 'Electronics', 'Hand-patched modular rig in a walnut case. All oscillators calibrated.', 1200, 50, 45, null, null, true],
  ];
  for (const [image, title, category, description, start, inc, minutes, reserve, buyNow, anti] of lots) {
    const item = AuctionItem.draft({
      id: `lot-${image}`, title, category, description, imageUrl: `/img/${image}.svg`,
      sellerId: 'seller-aria', startingPrice: start * 100, minIncrement: inc * 100,
      durationMs: minutes * 60_000, antiSnipingEnabled: anti,
      strategy: { reservePrice: reserve === null ? null : reserve * 100, buyNowPrice: buyNow === null ? null : buyNow * 100 },
      createdAt: now,
    });
    item.publish(now);
    house.auctions.set(item.id, item);
  }
  house.placeBid('liam', 'lot-camera', { amount: 320_00 });
  house.placeBid('sofia', 'lot-camera', { amount: 340_00 });
  house.placeBid('maya', 'lot-art', { amount: 650_00 });
}
