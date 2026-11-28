// Three HCMC sellers on Solana devnet, each paid to its own wallet over x402.
// Inventory is seeded demo data and resets on restart. Payment settles only on a 2xx answer,
// so a sold-out request is never charged.
import express from "express";
import { paymentMiddlewareFromConfig } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactSvmScheme } from "@x402/svm/exact/server";

const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const PORT = Number(process.env.PORT) || 4403;
const PAY_TO = {
  hotel: process.env.PAY_TO_HOTEL,
  restaurant: process.env.PAY_TO_RESTAURANT,
  transfer: process.env.PAY_TO_TRANSFER,
};
for (const [k, v] of Object.entries(PAY_TO)) {
  if (!v) {
    console.error(`Set PAY_TO_${k.toUpperCase()} to the seller's devnet address.`);
    process.exit(1);
  }
}

// Seeded demo inventory. It refills every hour so a live demo never runs dry.
const SEED_ROOMS = { standard: 6, deluxe: 3 };
const SEED_TABLES = { "18:00": 5, "19:00": 5, "20:00": 5 };
const rooms = { ...SEED_ROOMS };
const tables = { ...SEED_TABLES };
setInterval(() => {
  Object.assign(rooms, SEED_ROOMS);
  Object.assign(tables, SEED_TABLES);
}, 3_600_000);
let seq = 1000;
const code = (prefix) => `${prefix}-${++seq}`;

const app = express();
app.get("/", (_req, res) =>
  res.json({ city: "hcmc", sellers: ["/hotel/book", "/restaurant/reserve", "/transfer/quote"], note: "Demo inventory, devnet payments." }),
);

app.use(
  paymentMiddlewareFromConfig(
    {
      "GET /hotel/book": {
        accepts: [{ scheme: "exact", network: DEVNET, price: "$0.02", payTo: PAY_TO.hotel }],
        description: "Saigon Riverside Hotel: book one night (demo inventory)",
        mimeType: "application/json",
      },
      "GET /restaurant/reserve": {
        accepts: [{ scheme: "exact", network: DEVNET, price: "$0.01", payTo: PAY_TO.restaurant }],
        description: "Bep Nha Saigon: reserve a table (demo inventory)",
        mimeType: "application/json",
      },
      "GET /transfer/quote": {
        accepts: [{ scheme: "exact", network: DEVNET, price: "$0.01", payTo: PAY_TO.transfer }],
        description: "Tan Son Nhat airport transfer: fixed quote and booking code (demo)",
        mimeType: "application/json",
      },
    },
    new HTTPFacilitatorClient({ url: "https://x402.org/facilitator" }),
    [{ network: DEVNET, server: new ExactSvmScheme() }],
  ),
);

app.get("/hotel/book", (req, res) => {
  const type = req.query.room === "deluxe" ? "deluxe" : "standard";
  if (rooms[type] <= 0) return res.status(409).json({ error: `No ${type} rooms left tonight` });
  rooms[type] -= 1;
  res.json({ seller: "Saigon Riverside Hotel", city: "hcmc", room: type, nights: 1, confirmation: code("HTL"), roomsLeft: rooms[type], demo: true });
});

app.get("/restaurant/reserve", (req, res) => {
  const time = typeof req.query.time === "string" && tables[req.query.time] !== undefined ? req.query.time : "19:00";
  if (tables[time] <= 0) return res.status(409).json({ error: `No tables at ${time}` });
  tables[time] -= 1;
  res.json({ seller: "Bep Nha Saigon", city: "hcmc", time, party: Number(req.query.party) || 2, confirmation: code("TBL"), tablesLeftAtTime: tables[time], demo: true });
});

app.get("/transfer/quote", (_req, res) => {
  res.json({ seller: "Tan Son Nhat Transfer", city: "hcmc", route: "SGN airport -> District 1", fareVnd: 250000, etaMinutes: 35, booking: code("TRF"), demo: true });
});

app.listen(PORT, () => console.log(`HCMC sellers on :${PORT}`));
