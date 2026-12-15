import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { AuctionHouse } from './domain/AuctionHouse.ts';
import { JsonStore } from './persistence/JsonStore.ts';
import { seed } from './persistence/seed.ts';
import { AuctionGateway } from './realtime/gateway.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_FILE = process.env.DATA_FILE || fileURLToPath(new URL('../data/db.json', import.meta.url));

const house = new AuctionHouse();
const store = new JsonStore(DATA_FILE);
if (!store.load(house)) {
  seed(house);
  store.save(house);
}
house.onChange(() => store.save(house));

const app = express();
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
app.get('/api/health', (_req, res) => { res.json({ ok: true, auctions: house.auctions.size }); });

const httpServer = createServer(app);
new AuctionGateway(new Server(httpServer), house);

house.tick(); // settle anything that expired while the server was down
setInterval(() => house.tick(), 500);

httpServer.listen(PORT, () => console.log(`SmartBid running at http://localhost:${PORT}`));
