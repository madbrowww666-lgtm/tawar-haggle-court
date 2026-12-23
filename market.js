// TAWAR! market core — deterministic negotiation engine.
// Same inputs => same transcript, every time. No LLM, no API key, no server.
// Prices are labelled EXAMPLE prices for the demo, not live market data.

export const CATALOG = [
  { id: "beras",  name: "Beras 5 kg",        en: "Rice 5 kg",        price: 72000, floorRatio: 0.84, emoji: "🍚" },
  { id: "minyak", name: "Minyak goreng 2 L", en: "Cooking oil 2 L",  price: 42000, floorRatio: 0.86, emoji: "🫙" },
  { id: "gula",   name: "Gula pasir 1 kg",   en: "Sugar 1 kg",       price: 17500, floorRatio: 0.88, emoji: "🧂" },
  { id: "telur",  name: "Telur ayam 1 kg",   en: "Eggs 1 kg",        price: 28000, floorRatio: 0.85, emoji: "🥚" },
  { id: "kopi",   name: "Kopi bubuk 200 g",  en: "Ground coffee 200 g", price: 38000, floorRatio: 0.80, emoji: "☕" },
  { id: "mie",    name: "Mie instan ×10",    en: "Instant noodles ×10", price: 32000, floorRatio: 0.87, emoji: "🍜" },
  { id: "tepung", name: "Tepung terigu 1 kg",en: "Wheat flour 1 kg", price: 13000, floorRatio: 0.89, emoji: "🌾" },
  { id: "susu",   name: "Susu UHT 1 L",      en: "UHT milk 1 L",     price: 21000, floorRatio: 0.86, emoji: "🥛" },
];

export const BASKETS = {
  sembako: { label: "Sembako Keluarga", en: "Family staples", items: { beras: 1, minyak: 1, gula: 2, telur: 1, tepung: 1 } },
  warteg:  { label: "Warteg Sebulan",   en: "Food stall, a month", items: { beras: 4, minyak: 3, telur: 3, mie: 2, gula: 2 } },
  kios:    { label: "Kios Kopi & Gula", en: "Coffee kiosk", items: { kopi: 3, gula: 3, susu: 4 } },
  anakkos: { label: "Anak Kos Survival",en: "Dorm survival kit", items: { mie: 2, telur: 1, kopi: 1, susu: 2 } },
};

export function basketTotals(items) {
  let ask = 0, floor = 0; const lines = [];
  for (const item of CATALOG) {
    const qty = Math.max(0, Math.floor(items[item.id] || 0));
    if (!qty) continue;
    const lineAsk = item.price * qty;
    const lineFloor = Math.round(item.price * item.floorRatio) * qty;
    ask += lineAsk; floor += lineFloor;
    lines.push({ ...item, qty, lineAsk, lineFloor });
  }
  return { ask, floor, lines };
}

const round500 = (n) => Math.max(500, Math.round(n / 500) * 500);

// Buyer: hard budget cap, opens low (aggression), concessions shrink.
// Seller: secret floor, concedes geometrically (stubbornness slows it).
// Max 6 rounds. Deal only inside [floor, budget]. Otherwise walk away.
export function negotiate({ items, budget, aggression = 0.6, stubbornness = 0.5, maxRounds = 6 }) {
  const { ask, floor, lines } = basketTotals(items);
  if (!lines.length) return { status: "empty", ask, floor, lines, rounds: [] };
  budget = Math.max(0, Math.round(budget));
  const rounds = [];
  let sellerAsk = ask;
  let buyerOffer = round500(Math.min(budget, ask * (0.78 - 0.18 * aggression)));
  if (budget < floor) {
    rounds.push({ n: 1, buyer: buyerOffer, seller: sellerAsk, note: "buyer opens" });
    rounds.push({ n: 2, buyer: round500(budget), seller: sellerAsk, note: "buyer final — hard cap" });
    return { status: "walkaway", ask, floor, budget, lines, rounds,
      reason: "Budget is below the seller's floor. The buyer agent walks away instead of breaking its mandate." };
  }
  for (let n = 1; n <= maxRounds; n++) {
    rounds.push({ n, buyer: buyerOffer, seller: sellerAsk, note: n === 1 ? "buyer opens" : "counter" });
    if (buyerOffer >= sellerAsk * 0.995) {
      return deal({ price: Math.min(sellerAsk, budget), ask, floor, budget, lines, rounds });
    }
    if (n === maxRounds) break;
    // seller concedes toward floor, never below it
    const sellerStep = (sellerAsk - floor) * (0.44 - 0.16 * stubbornness);
    sellerAsk = Math.max(floor, round500(sellerAsk - sellerStep));
    // buyer concedes toward budget, steps shrink each round
    const buyerStep = (budget - buyerOffer) * (0.46 - 0.05 * n);
    buyerOffer = Math.min(budget, round500(buyerOffer + Math.max(500, buyerStep)));
    if (buyerOffer >= sellerAsk) {
      const price = round500((buyerOffer + sellerAsk) / 2);
      rounds.push({ n: n + 1, buyer: buyerOffer, seller: sellerAsk, note: "crossed — split the gap" });
      return deal({ price: Math.min(Math.max(price, floor), budget), ask, floor, budget, lines, rounds });
    }
  }
  // final round: midpoint if both mandates allow it
  const mid = round500((buyerOffer + sellerAsk) / 2);
  if (mid >= floor && mid <= budget) {
    rounds.push({ n: maxRounds + 1, buyer: buyerOffer, seller: sellerAsk, note: "hakim splits the last gap" });
    return deal({ price: mid, ask, floor, budget, lines, rounds });
  }
  return { status: "walkaway", ask, floor, budget, lines, rounds,
    reason: "No price satisfied both mandates inside the round limit." };
}

function deal({ price, ask, floor, budget, lines, rounds }) {
  const saved = ask - price;
  const fairness = ask === floor ? 50 : Math.round(100 * (1 - (price - floor) / (ask - floor)));
  return { status: "deal", price, ask, floor, budget, lines, rounds, saved,
    savedPct: ask ? Math.round(1000 * saved / ask) / 10 : 0, fairness,
    dealId: "TAWAR-" + Math.abs([...JSON.stringify([price, ask, rounds.length])].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)).toString(36).toUpperCase() };
}

export const idr = (n) => "Rp" + Math.round(n).toLocaleString("id-ID");
