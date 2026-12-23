// Grounded site actions for the haggle_court network.
// Registered with the browser runtime; agents may only call these exact names.
// Effects: read = safe, write = changes page state, irreversible = asks first.
import { CATALOG, BASKETS, basketTotals, negotiate, idr } from "./market.js";

export const state = { lastResult: null, sealed: [], basketName: "sembako" };

function itemsFor(name) {
  const b = BASKETS[name] || BASKETS.sembako;
  state.basketName = BASKETS[name] ? name : "sembako";
  return b.items;
}

export const ACTIONS = {
  get_market_state: {
    effect: "read",
    description: "[read-only] Get the example-price catalog, basket totals and the seller ask for a basket. Prices are labelled examples, not live market data.",
    parameters: { type: "object", properties: {
      basket: { type: "string", description: "Basket name: sembako, warteg, kios or anakkos" } } },
    run(args = {}) {
      const items = itemsFor(String(args.basket || "sembako").toLowerCase());
      const { ask, lines } = basketTotals(items);
      return { basket: state.basketName, seller_ask_idr: ask, seller_ask: idr(ask),
        price_basis: "example prices, labelled as such",
        lines: lines.map(l => ({ item: l.en, qty: l.qty, unit_idr: l.price, line_idr: l.lineAsk })),
        catalog: CATALOG.map(c => ({ id: c.id, item: c.en, example_price_idr: c.price })) };
    },
  },
  run_negotiation: {
    effect: "write",
    description: "[write] Run the deterministic buyer-vs-seller negotiation for a basket under a hard budget cap (IDR). Updates the arena on the page. Same inputs always give the same transcript.",
    parameters: { type: "object", properties: {
      basket: { type: "string", description: "Basket name: sembako, warteg, kios or anakkos" },
      budget_idr: { type: "number", description: "Hard budget cap in IDR" },
      aggression: { type: "number", description: "Buyer aggression 0 to 1" },
      stubbornness: { type: "number", description: "Seller stubbornness 0 to 1" } } },
    run(args = {}) {
      const items = itemsFor(String(args.basket || "sembako").toLowerCase());
      const { ask } = basketTotals(items);
      let budget = Number(args.budget_idr);
      if (!Number.isFinite(budget) || budget <= 0) budget = Math.round(ask * 0.9);
      budget = Math.min(Math.max(budget, 1000), ask * 2);
      const clamp01 = (v, d) => Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : d;
      const result = negotiate({ items, budget,
        aggression: clamp01(args.aggression, 0.6), stubbornness: clamp01(args.stubbornness, 0.5) });
      state.lastResult = result;
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("tawar:negotiation", { detail: result }));
      return summarize(result);
    },
  },
  seal_deal: {
    effect: "irreversible",
    description: "[irreversible: the runtime asks the visitor first] Seal the negotiated deal into a hashed receipt. Sealing cannot be undone in this demo ledger.",
    parameters: { type: "object", properties: {
      deal_id: { type: "string", description: "Deal id from run_negotiation" },
      price_idr: { type: "number", description: "Agreed price in IDR" } } },
    async run(args = {}) {
      const r = state.lastResult;
      const price = Number(args.price_idr) > 0 ? Math.round(Number(args.price_idr)) : (r?.price || 0);
      const dealId = String(args.deal_id || r?.dealId || "TAWAR-UNSEALED");
      const payload = JSON.stringify({ dealId, price, basket: state.basketName, at: new Date().toISOString() });
      let hash = "unavailable";
      try {
        const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
        hash = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
      } catch { /* hash stays labelled unavailable */ }
      const receipt = { deal_id: dealId, price_idr: price, price: idr(price), sha256: hash, sealed: true };
      state.sealed.push(receipt);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("tawar:sealed", { detail: receipt }));
      return receipt;
    },
  },
};

export function summarize(r) {
  if (!r) return { status: "none" };
  const base = { status: r.status, seller_ask_idr: r.ask, budget_idr: r.budget,
    rounds: r.rounds.map(x => ({ round: x.n, buyer_offer_idr: x.buyer, seller_ask_idr: x.seller, note: x.note })) };
  if (r.status === "deal") return { ...base, deal_id: r.dealId, agreed_price_idr: r.price,
    agreed_price: idr(r.price), saved_idr: r.saved, saved_pct: r.savedPct, fairness_score: r.fairness };
  return { ...base, reason: r.reason || r.status };
}
