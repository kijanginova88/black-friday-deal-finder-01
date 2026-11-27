// Deal Lantern — renders the checked Black Friday deals from deals.json,
// with search, category / store / discount / verdict filters, sorting,
// a same-product-across-stores comparison, and a detail view per deal.
// All data is local; nothing is fetched from another origin.
const money = (n) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneyShort = (n) =>
  "$" + (Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(2));
const pctOff = (d) => Math.round((1 - d.sale / d.usual) * 100);
const saved = (d) => d.usual - d.sale;

const VERDICT_LABEL = { "new-low": "New low", strong: "Strong deal", routine: "Routine sale" };

const state = { q: "", category: "", store: "", discount: 0, verdict: "", sort: "discount" };
let deals = [];

const $ = (id) => document.getElementById(id);
const grid = $("grid"), emptyMsg = $("empty"), resultCount = $("result-count");

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  state.q = h.get("q") || "";
  state.category = h.get("cat") || "";
  state.store = h.get("store") || "";
  state.discount = Number(h.get("off") || 0);
  state.verdict = h.get("verdict") || "";
  state.sort = h.get("sort") || "discount";
  return h.get("deal") || "";
}

function writeHash(dealId) {
  const h = new URLSearchParams();
  if (state.q) h.set("q", state.q);
  if (state.category) h.set("cat", state.category);
  if (state.store) h.set("store", state.store);
  if (state.discount) h.set("off", String(state.discount));
  if (state.verdict) h.set("verdict", state.verdict);
  if (state.sort !== "discount") h.set("sort", state.sort);
  if (dealId) h.set("deal", dealId);
  history.replaceState(null, "", "#" + h.toString());
}

function fillSelect(el, values) {
  for (const v of values) {
    const o = document.createElement("option");
    o.value = v; o.textContent = v;
    el.appendChild(o);
  }
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = deals.filter((d) => {
    if (q && !(d.product + " " + d.brand + " " + d.store).toLowerCase().includes(q)) return false;
    if (state.category && d.category !== state.category) return false;
    if (state.store && d.store !== state.store) return false;
    if (state.discount && pctOff(d) < state.discount) return false;
    if (state.verdict && d.verdict !== state.verdict) return false;
    return true;
  });
  const by = {
    discount: (a, b) => pctOff(b) - pctOff(a) || saved(b) - saved(a),
    saved: (a, b) => saved(b) - saved(a),
    "price-asc": (a, b) => a.sale - b.sale,
    "price-desc": (a, b) => b.sale - a.sale,
    name: (a, b) => a.product.localeCompare(b.product),
  };
  return list.sort(by[state.sort] || by.discount);
}

function cardEl(d) {
  const b = document.createElement("article");
  b.className = "card";
  b.tabIndex = 0;
  b.setAttribute("role", "button");
  b.setAttribute("aria-label", `${d.product}, ${moneyShort(d.sale)} at ${d.store}, ${pctOff(d)}% off`);
  b.innerHTML =
    `<div class="card-top"><span class="card-cat"></span><span class="card-store"></span></div>` +
    `<h3></h3><p class="card-brand"></p>` +
    `<div class="price-row"><span class="price-sale"></span><span class="price-usual"></span>` +
    `<span class="off-badge"></span></div>` +
    `<p class="save-line"></p>` +
    `<p><span class="pill"></span></p>` +
    `<p class="evidence"></p>` +
    `<p class="checked"></p>` +
    `<a class="go" target="_blank" rel="noopener">View deal at ${d.store} &nearr;</a>`;
  b.querySelector(".card-cat").textContent = d.category;
  b.querySelector(".card-store").textContent = d.store;
  b.querySelector("h3").textContent = d.product;
  b.querySelector(".card-brand").textContent = d.brand;
  b.querySelector(".price-sale").textContent = moneyShort(d.sale);
  b.querySelector(".price-usual").textContent = money(d.usual);
  b.querySelector(".off-badge").textContent = pctOff(d) + "% off";
  b.querySelector(".save-line").textContent = "You save " + money(saved(d));
  const pill = b.querySelector(".pill");
  pill.classList.add("pill-" + d.verdict);
  pill.textContent = VERDICT_LABEL[d.verdict];
  b.querySelector(".evidence").textContent = d.evidence;
  b.querySelector(".checked").textContent = "Checked " + d.checked + " · via " + d.source;
  const link = b.querySelector(".go");
  link.href = d.url;
  link.addEventListener("click", (e) => e.stopPropagation());
  const open = () => openDetail(d.id);
  b.addEventListener("click", open);
  b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  return b;
}

function render() {
  const list = filtered();
  grid.replaceChildren(...list.map(cardEl));
  emptyMsg.hidden = list.length > 0;
  resultCount.textContent =
    list.length === deals.length
      ? `Showing all ${deals.length} deals, sorted by ${$("sort").selectedOptions[0].textContent.toLowerCase()}.`
      : `Showing ${list.length} of ${deals.length} deals.`;
  renderCompare();
}

function renderCompare() {
  const groups = {};
  for (const d of deals) if (d.group) (groups[d.group] ||= []).push(d);
  const multi = Object.values(groups).filter((g) => g.length > 1);
  const box = $("compare");
  if (!multi.length) { box.replaceChildren(); return; }
  const h = document.createElement("h2");
  h.textContent = "Same product, more than one store";
  const sub = document.createElement("p");
  sub.className = "sub";
  sub.textContent = "A few products are on sale at several stores. The cheapest price is marked — check the other store only if the first sells out.";
  const rows = document.createElement("div");
  rows.className = "compare-rows";
  for (const g of multi) {
    const cheapest = Math.min(...g.map((d) => d.sale));
    const card = document.createElement("div");
    card.className = "compare-card";
    const title = document.createElement("h3");
    title.textContent = g[0].product;
    card.appendChild(title);
    const table = document.createElement("table");
    const sorted = [...g].sort((a, b) => a.sale - b.sale);
    for (const d of sorted) {
      const tr = document.createElement("tr");
      if (d.sale === cheapest) tr.className = "cheapest";
      const tdStore = document.createElement("td");
      tdStore.textContent = d.store + (d.sale === cheapest ? " — cheapest" : "");
      const tdPrice = document.createElement("td");
      tdPrice.textContent = moneyShort(d.sale) + " (was " + moneyShort(d.usual) + ")";
      tr.append(tdStore, tdPrice);
      table.appendChild(tr);
    }
    card.appendChild(table);
    rows.appendChild(card);
  }
  box.replaceChildren(h, sub, rows);
}

function openDetail(id) {
  const d = deals.find((x) => x.id === id);
  if (!d) return;
  const body = $("detail-body");
  body.innerHTML =
    `<h2></h2><p class="detail-meta"></p>` +
    `<div class="price-row"><span class="price-sale"></span><span class="price-usual"></span>` +
    `<span class="off-badge"></span></div>` +
    `<p class="save-line"></p><p><span class="pill"></span></p>` +
    `<p class="evidence"></p><p class="checked"></p>` +
    `<a class="go" target="_blank" rel="noopener">View deal at ${d.store} &nearr;</a>` +
    `<p class="source-line"></p>`;
  body.querySelector("h2").textContent = d.product;
  body.querySelector(".detail-meta").textContent = `${d.brand} · ${d.category} · ${d.store}`;
  body.querySelector(".price-sale").textContent = moneyShort(d.sale);
  body.querySelector(".price-usual").textContent = money(d.usual);
  body.querySelector(".off-badge").textContent = pctOff(d) + "% off";
  body.querySelector(".save-line").textContent = "You save " + money(saved(d)) + " against the usual price.";
  const pill = body.querySelector(".pill");
  pill.classList.add("pill-" + d.verdict);
  pill.textContent = VERDICT_LABEL[d.verdict];
  body.querySelector(".evidence").textContent = d.evidence;
  body.querySelector(".checked").textContent = "Price checked " + d.checked + " · via " + d.source + ".";
  const link = body.querySelector(".go");
  link.href = d.url;
  body.querySelector(".source-line").textContent =
    "Price source: " + d.source + ". Prices can change or sell out — confirm on the store page before buying.";
  writeHash(d.id);
  $("detail").showModal();
}

function syncControls() {
  $("search").value = state.q;
  $("category").value = state.category;
  $("store").value = state.store;
  $("discount").value = String(state.discount);
  $("verdict").value = state.verdict;
  $("sort").value = state.sort;
}

function stats() {
  const biggest = Math.max(...deals.map(pctOff));
  const total = deals.reduce((s, d) => s + saved(d), 0);
  $("stat-deals").textContent = String(deals.length);
  $("stat-stores").textContent = String(new Set(deals.map((d) => d.store)).size);
  $("stat-biggest").textContent = biggest + "% off";
  $("stat-savings").textContent = "$" + Math.round(total).toLocaleString("en-US");
}

async function init() {
  const res = await fetch("deals.json");
  deals = await res.json();
  fillSelect($("category"), [...new Set(deals.map((d) => d.category))].sort());
  fillSelect($("store"), [...new Set(deals.map((d) => d.store))].sort());
  const dealId = readHash();
  syncControls();
  stats();
  render();
  if (dealId) openDetail(dealId);

  $("search").addEventListener("input", (e) => { state.q = e.target.value; writeHash(); render(); });
  $("category").addEventListener("change", (e) => { state.category = e.target.value; writeHash(); render(); });
  $("store").addEventListener("change", (e) => { state.store = e.target.value; writeHash(); render(); });
  $("discount").addEventListener("change", (e) => { state.discount = Number(e.target.value); writeHash(); render(); });
  $("verdict").addEventListener("change", (e) => { state.verdict = e.target.value; writeHash(); render(); });
  $("sort").addEventListener("change", (e) => { state.sort = e.target.value; writeHash(); render(); });
  $("detail").addEventListener("close", () => writeHash());
  window.addEventListener("hashchange", () => { const id = readHash(); syncControls(); render(); if (id) openDetail(id); });
}

init();
