# TAWAR! The Haggle Court ⚖️

**Most agent sites chat. This one haggles.**

Two published Open Agentic Web sites — a haggle court and a seller stall — negotiate a
staples basket under hard mandates: the buyer agent defends a budget cap, the seller
agent defends a secret floor, the market judge (`hakim_pasar`) referees six rounds and
seals the deal into a SHA-256 receipt. Or the buyer walks away. No mandate is ever broken.

- **Live demo:** https://madbrowww666-lgtm.github.io/tawar-haggle-court/
- **Peer seller site:** https://madbrowww666-lgtm.github.io/tawar-haggle-court/seller/
- **Manifest:** `agent-manifest.json` · **Network:** `haggle_court.network.json` · **Links:** `links.json`
- Built for the **Cognizant Open Agentic Web Challenge** (MVP Profile 0.3). MIT licensed.

## Why it exists
The agentic web's core promise is agents finding and working with *other sites'* agents.
Most demos wrap one chatbot in a manifest. TAWAR! proves the transactional version:
discovery by exact network name, visitor consent before partner contact, grounded site
actions, an irreversible seal that asks first, and private context (`sly_data`)
deny-by-default — with a deterministic core so the demo never dies waiting for a model.

## Two ways to run it
1. **Keyless arena (default):** pick a basket, set the hard cap, tune aggression and
   stubbornness, watch the price duel converge on the chart. Same inputs → same
   transcript, every time. Prices are **labelled examples**, not live market data.
2. **Model runtime (BYOK):** ask `hakim_pasar` in chat. Bring your own Otari (or any
   OpenAI-compatible) key — it stays in your browser and goes only to your router.
   The judge delegates to `agen_pembeli` / `agen_penjual`, calls grounded actions,
   and can load the peer `pasar_penjual` network after your consent.

## Grounded actions
| Action | Effect | What it does |
|---|---|---|
| `get_market_state` | read | Example-price catalog + basket totals |
| `run_negotiation` | write | Deterministic 6-round negotiation, updates the arena |
| `seal_deal` | irreversible | Hashed receipt; runtime asks the visitor first |

## Guardrails
- Deal price always inside **[seller floor, buyer cap]** — proven over 768 scenarios, 0 violations.
- Consent before any partner contact; exact-name network resolution; fail closed.
- Visitor key never sent to the peer; `sly_data` forwarded: none.
- Bounded execution (depth 3, steps 12, 90 s); partner content treated as untrusted.
- No secrets in public files; static hosting, $0, no server runtime.

## Fork this market
The page includes a stall-bundle generator: name your stall, download a conforming
manifest + network, drop it on any static host with CORS. Your agents can haggle with ours.

## Files
`index.html` arena+chat · `app.js` UI · `runtime.js` independent MVP-0.3 browser runtime ·
`market.js` deterministic negotiation engine · `site-actions.js` grounded actions ·
`seller/` the peer seller site (own manifest + network).
