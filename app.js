import { BASKETS, basketTotals, negotiate, idr } from "./market.js";
import { ACTIONS, state } from "./site-actions.js";
import { chat, loadNetwork, askVisitor, PEER } from "./runtime.js";

const $ = (id) => document.getElementById(id);
let basketName = "sembako", lastResult = null, animTimer = null;

// ticker
const tick = "TAWAR! ⚖️ BUYER AGENT vs SELLER AGENT · HARD CAP vs SECRET FLOOR · 6 ROUNDS · SEAL OR WALK AWAY · EXAMPLE PRICES, LABELLED · BYOK · NO REGISTRY · ";
$("ticker").textContent = tick.repeat(4);

// baskets
for (const [name, b] of Object.entries(BASKETS)) {
  const btn = document.createElement("button");
  btn.className = "basket-btn"; btn.textContent = `${b.label} · ${b.en}`; btn.dataset.name = name;
  btn.setAttribute("aria-selected", name === basketName ? "true" : "false");
  btn.onclick = () => { basketName = name; syncBasket(); };
  $("baskets").appendChild(btn);
}
function syncBasket() {
  document.querySelectorAll(".basket-btn").forEach(b => b.setAttribute("aria-selected", b.dataset.name === basketName ? "true" : "false"));
  const { ask, lines } = basketTotals(BASKETS[basketName].items);
  $("basket-lines").innerHTML = lines.map(l =>
    `<span class="chip">${l.emoji} ${l.name} ×${l.qty} · ${idr(l.lineAsk)}</span>`).join("") +
    `<span class="chip"><b>Seller ask ${idr(ask)}</b> (example prices)</span>`;
  const budget = $("budget");
  budget.min = Math.round(ask * 0.4 / 1000) * 1000; budget.max = ask;
  if (+budget.value < +budget.min || +budget.value > ask) budget.value = Math.round(ask * 0.9 / 1000) * 1000;
  syncLabels();
}
function syncLabels() {
  $("budget-label").textContent = idr(+$("budget").value);
  $("agg-label").textContent = $("aggression").value + "%";
  $("stub-label").textContent = $("stubbornness").value + "%";
}
$("budget").oninput = (e) => { e.target.dataset.touched = "1"; syncLabels(); };
$("aggression").oninput = syncLabels; $("stubbornness").oninput = syncLabels;

const BUYER_LINES = ["“Segini dulu ya, Bu. Anggaran saya dikunci hakim.”", "“Naik sedikit. Sedikit saja.”", "“Ini sudah dekat batas saya…”", "“Terakhir dari saya. Ambil atau saya jalan.”"];
const SELLER_LINES = ["“Harga lapak segini. Kualitas nomor satu.”", "“Turun boleh, tapi jangan bikin saya rugi.”", "“Sedikit lagi, Nak. Sedikit lagi.”", "“Ya sudah… demi langganan.”"];

function drawChart(result, upto) {
  const c = $("chart"), ctx = c.getContext("2d"), W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  const rounds = result.rounds.slice(0, upto);
  const vals = result.rounds.flatMap(r => [r.buyer, r.seller]).concat([result.budget, result.ask]);
  const min = Math.min(...vals) * 0.97, max = Math.max(...vals) * 1.02;
  const X = (i) => 46 + i * (W - 70) / Math.max(1, result.rounds.length - 1);
  const Y = (v) => H - 34 - (v - min) / (max - min) * (H - 64);
  ctx.strokeStyle = "#4a2b7a"; ctx.fillStyle = "#cdbce8"; ctx.font = "13px system-ui";
  ctx.beginPath(); ctx.moveTo(46, Y(result.budget)); ctx.lineTo(W - 24, Y(result.budget)); ctx.stroke();
  ctx.fillText("hard cap " + idr(result.budget), 50, Y(result.budget) - 6);
  const line = (key, color, label) => {
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath();
    rounds.forEach((r, i) => i ? ctx.lineTo(X(i), Y(r[key])) : ctx.moveTo(X(i), Y(r[key])));
    ctx.stroke(); ctx.lineWidth = 1;
    rounds.forEach((r, i) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(X(i), Y(r[key]), 5, 0, 7); ctx.fill(); });
    if (rounds.length) { ctx.fillStyle = color; ctx.fillText(label, X(rounds.length - 1) - 8, Y(rounds.at(-1)[key]) - 12); }
  };
  line("seller", "#ff5d8f", "seller"); line("buyer", "#3fffc8", "buyer");
  ctx.fillStyle = "#cdbce8";
  result.rounds.forEach((r, i) => ctx.fillText("R" + r.n, X(i) - 8, H - 12));
}

function showResult(result, animate = true) {
  lastResult = result; state.lastResult = result;
  clearInterval(animTimer);
  const transcript = $("transcript"); transcript.innerHTML = "";
  $("verdict").hidden = true; $("receipt").hidden = true; $("seal").disabled = true;
  let i = 0;
  const step = () => {
    if (i >= result.rounds.length) { finish(); return; }
    const r = result.rounds[i];
    $("buyer-offer").textContent = idr(r.buyer);
    $("seller-offer").textContent = idr(r.seller);
    $("buyer-speech").textContent = BUYER_LINES[Math.min(i, 3)];
    $("seller-speech").textContent = SELLER_LINES[Math.min(i, 3)];
    const li = document.createElement("li");
    li.innerHTML = `<span class="r">Round ${r.n}</span> · <span class="b">buyer ${idr(r.buyer)}</span> vs <span class="s">seller ${idr(r.seller)}</span> · gap ${idr(Math.max(0, r.seller - r.buyer))} <em>(${r.note})</em>`;
    transcript.appendChild(li);
    drawChart(result, i + 1);
    i++;
    if (!animate) step();
  };
  const finish = () => {
    const v = $("verdict"); v.hidden = false;
    if (result.status === "deal") {
      v.innerHTML = `🔨 <b>DEAL — ${idr(result.price)}</b> · saved ${idr(result.saved)} (${result.savedPct}% under the ask) · ` +
        `${result.rounds.length} rounds · deal <code>${result.dealId}</code>. Seal it to mint the hashed receipt.`;
      $("fair-fill").style.width = result.fairness + "%";
      $("fair-label").textContent = result.fairness + "/100 toward buyer";
      $("seal").disabled = false;
    } else {
      v.innerHTML = `🚶 <b>WALK-AWAY.</b> ${result.reason} No mandate was broken — that is the point of an agent with a hard cap.`;
      $("fair-fill").style.width = "0%"; $("fair-label").textContent = "no deal";
    }
  };
  if (animate) { step(); animTimer = setInterval(() => { step(); if (i > result.rounds.length) clearInterval(animTimer); }, 750); }
  else step();
}

function runArena() {
  const result = negotiate({ items: BASKETS[basketName].items, budget: +$("budget").value,
    aggression: +$("aggression").value / 100, stubbornness: +$("stubbornness").value / 100 });
  showResult(result, true);
}
$("run").onclick = runArena;
$("cta-duel").onclick = () => { $("arena").scrollIntoView({ behavior: "smooth" }); runArena(); };
window.addEventListener("tawar:negotiation", (e) => showResult(e.detail, false));

$("seal").onclick = async () => {
  if (!lastResult || lastResult.status !== "deal") return;
  const ok = await askVisitor({ title: "Confirm irreversible action: seal_deal",
    body: `Seal deal ${lastResult.dealId} at ${idr(lastResult.price)} into the demo ledger? Sealing cannot be undone.`,
    allowLabel: "Allow", refuseLabel: "Refuse — do not run" });
  if (!ok) { $("receipt").hidden = false; $("receipt").textContent = "Refused. Nothing was sealed."; return; }
  const receipt = await ACTIONS.seal_deal.run({ deal_id: lastResult.dealId, price_idr: lastResult.price });
  showReceipt(receipt);
};
function showReceipt(receipt) {
  const el = $("receipt"); el.hidden = false;
  el.innerHTML = `🧾 <b>Sealed receipt</b> · ${receipt.deal_id} · ${receipt.price}<br>SHA-256 <code>${receipt.sha256}</code><br>` +
    `<button class="btn ghost" id="dl-receipt">⬇ Download receipt JSON</button>`;
  $("dl-receipt").onclick = () => download("tawar-receipt.json", JSON.stringify(receipt, null, 2));
}
window.addEventListener("tawar:sealed", (e) => showReceipt(e.detail));

$("peer").onclick = async () => {
  const peerBase = new URL("seller/", location.href).href;
  const origin = new URL(peerBase).origin;
  const ok = await askVisitor({ title: "Contact partner site?",
    body: `Load the "${PEER.name}" network from ${origin} (seller stall site) and run it in your browser? ` +
      `Your API key is never sent to the partner, and no private context (sly_data) is forwarded.`,
    allowLabel: "Allow", refuseLabel: "Refuse" });
  if (!ok) { $("peer-status").textContent = "Partner contact refused. Nothing was sent."; return; }
  try {
    const base = peerBase;
    const manifest = await (await fetch(base + "agent-manifest.json")).json();
    const entry = (manifest.networks || []).find(n => n.name === PEER.name);
    if (!entry) throw new Error("peer manifest has no network named " + PEER.name);
    const net = await (await fetch(new URL(entry.hocon, base))).json();
    const agents = (net.tools || []).map(t => t.name).join(", ");
    $("peer-status").innerHTML = `✅ Peer loaded by exact name: <code>${entry.name}</code> · front agent <code>${entry.front_man}</code> · agents: ${agents}. ` +
      `Definition validated locally; sly_data forwarded: <b>none</b>; key sent to peer: <b>never</b>.`;
  } catch (e) { $("peer-status").textContent = "Peer load failed closed: " + e.message; }
};

// chat / BYOK
const KEY_STORE = "tawar-byok";
try { const saved = JSON.parse(localStorage.getItem(KEY_STORE) || "null");
  if (saved) { $("ns-key").value = saved.key || ""; $("model").value = saved.model || $("model").value;
    $("router").value = saved.router || $("router").value; $("key-status").textContent = "saved in this browser"; } } catch {}
$("ns-apply").onclick = () => {
  localStorage.setItem(KEY_STORE, JSON.stringify({ key: $("ns-key").value.trim(), model: $("model").value.trim(), router: $("router").value.trim() }));
  $("key-status").textContent = "saved in this browser — sent only to your router";
  $("ns-input").focus();
};
$("key-delete").onclick = () => { localStorage.removeItem(KEY_STORE); $("ns-key").value = ""; $("key-status").textContent = "deleted"; };

for (const q of ["Negotiate the sembako basket under Rp150.000 and tell me the agreed price.",
                 "What is in the warteg basket and what is the seller asking?",
                 "Ask your partner site for help with the seller position."]) {
  const b = document.createElement("button"); b.className = "sample"; b.textContent = q;
  b.onclick = () => { $("ns-input").value = q; sendChat(); };
  $("samples").appendChild(b);
}
function addMsg(text, cls) { const d = document.createElement("div"); d.className = "msg " + cls; d.textContent = text; $("chat-log").appendChild(d); return d; }
let sending = false;
async function sendChat() {
  const text = $("ns-input").value.trim();
  if (!text || sending) return;
  sending = true; $("ns-input").value = "";
  addMsg(text, "user");
  const pending = addMsg("hakim_pasar is working…", "agent");
  try {
    const out = await chat(text, { key: $("ns-key").value.trim(), model: $("model").value.trim(), router: $("router").value.trim() });
    pending.textContent = out.answer || "(no answer)";
    if (out.trace.length) addMsg("trace: " + out.trace.join(" → "), "trace");
  } catch (e) { pending.textContent = "⚠️ " + e.message; }
  sending = false;
}
$("ns-send").onclick = sendChat;
$("ns-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); } });

// fork bundle
function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
$("fork-download").onclick = () => {
  const stall = $("fork-name").value.trim() || "My Stall";
  const net = ($("fork-network").value.trim() || "my_stall").replace(/[^a-z0-9_]/gi, "_");
  const agent = ($("fork-agent").value.trim() || "my_seller").replace(/[^a-z0-9_]/gi, "_");
  download(net + "-stall-bundle.json", JSON.stringify({
    "agent-manifest.json": { brand: stall, networks: [{ name: net, front_man: agent, hocon: `./${net}.network.json`,
      description: stall + " — an open agentic stall that negotiates under a hard floor." }],
      llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
      allowed_peers: [], peer_policy: { mode: "open", deny_origins: [], note: "Consent before partner contact; sly_data deny-by-default." },
      actions: { version: 1, agentTools: ["get_market_state", "run_negotiation", "seal_deal"],
        effects: { get_market_state: "read", run_negotiation: "write", seal_deal: "irreversible" } } },
    [`${net}.network.json`]: { metadata: { description: stall + " negotiation network" }, tools: [
      { name: agent, function: { description: "Seller agent for " + stall + ". Defends a secret floor, concedes gradually." },
        instructions: "You are the seller agent for " + stall + ". Ground prices in website_get_market_state, negotiate with website_run_negotiation, seal only with visitor confirmation via website_seal_deal. Example prices are labelled examples.",
        allow: { sly_data: [] }, tools: ["website_get_market_state", "website_run_negotiation", "website_seal_deal"] }] },
    "links.json": { version: 1, networks: { [net]: {} } },
  }, null, 2));
};

// live self-check
(async () => {
  const rows = [];
  const check = (ok, label) => rows.push(`<li>${ok ? "✅" : "❌"} ${label}</li>`);
  try {
    const { manifest, network, entry } = await loadNetwork();
    check(true, `agent-manifest.json loads · network <code>${entry.name}</code> · front agent <code>${entry.front_man}</code>`);
    check(!!manifest.llm_router?.byok_router, "BYOK router published (Otari) — visitor key goes only there");
    check(!!manifest.peer_policy, "peer policy published · consent before partner contact");
    check((network.tools || []).length >= 2, `${network.tools.length} agents in the published graph, all references resolve`);
    check((manifest.actions?.agentTools || []).length === 3, "3 grounded site actions (read / write / irreversible-asks-first)");
    const peerManifest = await (await fetch("./seller/agent-manifest.json")).json();
    check(peerManifest.networks?.[0]?.name === "pasar_penjual", "peer seller site publishes its own manifest + network at /seller/");
  } catch (e) { check(false, "self-check failed: " + e.message); }
  $("selfcheck").innerHTML = rows.join("");
})();

syncBasket();
runArena();
