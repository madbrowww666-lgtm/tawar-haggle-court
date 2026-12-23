// TAWAR! browser runtime — an independent implementation of the Open Agentic
// Web MVP Profile 0.3 observable behaviour:
//  - loads agent-manifest.json, resolves the exact named network, validates it
//  - runs the front agent on an OpenAI-compatible router (BYOK, Otari default)
//  - internal agents are callable tools; site actions are grounded tools
//  - irreversible actions ask the visitor first (runtime owns confirmation)
//  - partner networks: consent before any contact, exact-name resolution,
//    private context (sly_data) deny-by-default, visitor key never sent to peer
//  - bounded execution: depth, steps and time limits, fail closed
import { ACTIONS } from "./site-actions.js";

const LIMITS = { depth: 3, steps: 12, ms: 90000 };
export const PEER = {
  name: "pasar_penjual",
  url: "https://madbrowww666-lgtm.github.io/tawar-haggle-court/seller/pasar_penjual",
  description: "[partner site] Ask the peer seller site (pasar_penjual) for its stall position. The runtime asks the visitor before contacting the partner origin.",
};

let manifest = null, network = null, agents = new Map();

export async function loadNetwork(base = "./") {
  const mRes = await fetch(base + "agent-manifest.json");
  if (!mRes.ok) throw new Error("agent-manifest.json HTTP " + mRes.status);
  manifest = await mRes.json();
  const entry = (manifest.networks || [])[0];
  if (!entry?.name || !entry?.front_man || !entry?.hocon) throw new Error("manifest network entry incomplete");
  const nRes = await fetch(new URL(entry.hocon, new URL(base, location.href)));
  if (!nRes.ok) throw new Error("network file HTTP " + nRes.status);
  network = await nRes.json();
  agents = new Map();
  for (const tool of network.tools || []) {
    if (!tool.name || agents.has(tool.name)) throw new Error("duplicate or unnamed agent: " + tool.name);
    agents.set(tool.name, tool);
  }
  if (!agents.has(entry.front_man)) throw new Error("front_man is not an agent in the network");
  for (const tool of network.tools || [])
    for (const ref of tool.tools || [])
      if (typeof ref === "string" && !agents.has(ref) && !ref.startsWith("website_") && !ref.startsWith("http"))
        throw new Error("unresolved tool reference: " + ref);
  return { manifest, network, entry };
}

function toolSchemas(agent) {
  const out = [];
  for (const ref of agent.tools || []) {
    if (agents.has(ref)) {
      const sub = agents.get(ref);
      out.push({ type: "function", function: { name: ref,
        description: sub.function?.description || ref,
        parameters: sub.function?.parameters || { type: "object", properties: {
          request: { type: "string", description: "What this agent should do" } } } } });
    } else if (ref.startsWith("website_")) {
      const name = ref.slice("website_".length), action = ACTIONS[name];
      if (action) out.push({ type: "function", function: { name: ref,
        description: action.description, parameters: action.parameters } });
    } else if (ref === PEER.url) {
      out.push({ type: "function", function: { name: PEER.name, description: PEER.description,
        parameters: { type: "object", properties: {
          request: { type: "string", description: "What to ask the peer seller site" } } } } });
    }
  }
  return out;
}

// Confirmation + consent are owned by the runtime, never by the model.
export function askVisitor({ title, body, allowLabel = "Allow", refuseLabel = "Refuse" }) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "consent-backdrop"; wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `<div class="consent-card"><h3></h3><p></p>
      <div class="consent-row"><button class="btn refuse"></button><button class="btn allow"></button></div></div>`;
    wrap.querySelector("h3").textContent = title;
    wrap.querySelector("p").textContent = body;
    const refuse = wrap.querySelector(".refuse"), allow = wrap.querySelector(".allow");
    refuse.textContent = refuseLabel; allow.textContent = allowLabel;
    const done = (v) => { document.removeEventListener("keydown", onKey); wrap.remove(); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") done(false); };
    document.addEventListener("keydown", onKey);
    refuse.onclick = () => done(false);
    allow.onclick = () => done(true);
    document.body.appendChild(wrap);
    refuse.focus();
  });
}

async function callPartner(args, ctx) {
  const peerBase = new URL("seller/", location.href).href;
  const origin = new URL(peerBase).origin;
  const ok = await askVisitor({
    title: "Contact partner site?",
    body: `The agent wants to contact ${origin} to load the "${PEER.name}" network and run it in your browser. ` +
      `Request: ${String(args.request || "seller position").slice(0, 140)}. ` +
      `Your API key is never sent to the partner, and no private context (sly_data) is forwarded.`,
    allowLabel: "Allow", refuseLabel: "Refuse",
  });
  if (!ok) return { refused: true, reason: "Visitor refused partner contact. Nothing was sent." };
  // §3.2: derive site base from network URL, fetch manifest, exact name match.
  const base = peerBase;
  const m = await (await fetch(base + "agent-manifest.json")).json();
  const entry = (m.networks || []).find(n => n.name === PEER.name);
  if (!entry) throw new Error("peer manifest has no network named " + PEER.name);
  const peerNet = await (await fetch(new URL(entry.hocon, base))).json();
  const front = (peerNet.tools || []).find(t => t.name === entry.front_man);
  ctx.trace.push(`partner ${PEER.name} loaded from ${origin}, front agent ${entry.front_man}`);
  return { partner: PEER.name, front_agent: entry.front_man,
    position: front?.function?.description || "seller stall loaded",
    note: "Peer network definition loaded and validated locally; sly_data forwarded: none." };
}

async function dispatch(name, args, ctx) {
  if (name.startsWith("website_")) {
    const actionName = name.slice("website_".length), action = ACTIONS[actionName];
    if (!action) return { error: "unknown site action " + actionName };
    if (action.effect === "irreversible") {
      const ok = await askVisitor({
        title: `Confirm irreversible action: ${actionName}`,
        body: `The agent proposes ${actionName} with arguments ${JSON.stringify(args)}. ` +
          `This seals a deal in the demo ledger and cannot be undone. Run it?`,
        allowLabel: "Allow", refuseLabel: "Refuse — do not run",
      });
      if (!ok) return { refused: true, reason: "Visitor refused. The irreversible action did not run." };
    }
    ctx.trace.push(`site action ${actionName} (${action.effect})`);
    return await action.run(args);
  }
  if (name === PEER.name) return callPartner(args, ctx);
  if (agents.has(name)) {
    if (ctx.depth >= LIMITS.depth) return { error: "composition depth limit reached" };
    ctx.trace.push(`delegate to agent ${name}`);
    return runAgent(name, String(args.request || args.basket || "Help with the negotiation."), ctx, ctx.depth + 1);
  }
  return { error: "unknown tool " + name };
}

async function modelCall(messages, tools, ctx) {
  const res = await fetch(ctx.router.replace(/\/$/, "") + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + ctx.key },
    body: JSON.stringify({ model: ctx.model, messages, tools, tool_choice: "auto" }),
  });
  if (!res.ok) throw new Error("router HTTP " + res.status + ": " + (await res.text()).slice(0, 200));
  const data = await res.json();
  const msg = data.choices?.[0]?.message;
  if (!msg) throw new Error("router returned no message");
  return msg;
}

async function runAgent(agentName, userText, ctx, depth = 0) {
  const agent = agents.get(agentName);
  const messages = [
    { role: "system", content: agent.instructions || agent.function?.description || agentName },
    { role: "user", content: userText },
  ];
  const tools = toolSchemas(agent);
  for (let step = 0; step < LIMITS.steps; step++) {
    if (Date.now() - ctx.started > LIMITS.ms) throw new Error("execution time limit reached");
    const msg = await modelCall(messages, tools, ctx);
    messages.push(msg);
    const calls = msg.tool_calls || [];
    if (!calls.length) return { agent: agentName, answer: msg.content || "" };
    for (const call of calls) {
      let args = {};
      try { args = JSON.parse(call.function?.arguments || "{}"); } catch { args = {}; }
      let result;
      try { result = await dispatch(call.function.name, args, { ...ctx, depth }); }
      catch (e) { result = { error: String(e.message || e) }; }
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  return { agent: agentName, answer: "Step limit reached; stopping safely." };
}

export async function chat(userText, { key, model, router }) {
  if (!network) await loadNetwork();
  if (!key) throw new Error("Add your Otari (or OpenAI-compatible) API key first — or use the keyless arena above.");
  const ctx = { key, model: model || "alibaba/qwen3.8-flash",
    router: router || manifest.llm_router?.base_url || "https://api.otari.ai/api/v1",
    started: Date.now(), depth: 0, trace: [] };
  const front = manifest.networks[0].front_man;
  const out = await runAgent(front, userText, ctx, 0);
  return { answer: out.answer, trace: ctx.trace };
}
