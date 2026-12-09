const AGENTS = [
  { id: "planner", name: "Planner", role: "plans the searches" },
  { id: "searcher", name: "Searcher", role: "Google Shopping + web" },
  { id: "scraper", name: "Scraper", role: "reads store pages" },
  { id: "extractor", name: "Extractor", role: "pulls out prices" },
  { id: "cleaner", name: "Cleaner", role: "dedupes, names models" },
  { id: "validator", name: "Validator", role: "removes wrong items" },
  { id: "storeAnalyst", name: "Store analyst", role: "sums up each store" },
  { id: "reporter", name: "Reporter", role: "sorts + final picks" },
];

const $ = (id) => document.getElementById(id);
const PAGE = 50;

let source = null;
let result = null;
let shown = PAGE;
let startedAt = 0;

const money = (n) => (n == null ? "" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ---- search ----

$("search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (q) start(q);
});

document.querySelectorAll(".examples button").forEach((b) =>
  b.addEventListener("click", () => {
    $("q").value = b.dataset.q;
    start(b.dataset.q);
  })
);

function start(q) {
  if (source) source.close();
  result = null;
  shown = PAGE;
  startedAt = Date.now();

  $("go").disabled = true;
  $("go").textContent = "Searching...";
  $("error").classList.add("hidden");
  $("results").classList.add("hidden");
  $("team").classList.remove("hidden");
  $("log").innerHTML = "";
  $("boss-say").textContent = "Looking at the task...";
  $("run-stats").textContent = "";
  renderAgents();

  source = new EventSource(`/api/search?q=${encodeURIComponent(q)}`);
  source.onmessage = (e) => handle(JSON.parse(e.data));
  source.onerror = () => {
    if (!result) showError("Lost the connection to the server.");
    finish();
  };
}

function finish() {
  if (source) source.close();
  source = null;
  $("go").disabled = false;
  $("go").textContent = "Search";
  document.querySelectorAll(".agent.working").forEach((n) => n.classList.remove("working"));
  $("node-supervisor").classList.remove("thinking");
}

function showError(msg) {
  $("error").textContent = msg;
  $("error").classList.remove("hidden");
}

// ---- live events ----

function handle(ev) {
  switch (ev.type) {
    case "supervisor": {
      $("node-supervisor").classList.add("thinking");
      const target = ev.next === "FINISH" ? "everyone's done, wrapping up" : `→ ${label(ev.next)}`;
      $("boss-say").textContent = `${ev.reason} ${target}`;
      log("boss", `<b>Supervisor</b> (step ${ev.step}): ${esc(ev.reason)} <span class="to">${esc(target)}</span>` +
        (ev.overridden ? ` <span class="muted">(wanted ${esc(ev.overridden)}, not ready yet)</span>` : ""));
      break;
    }
    case "agent-start":
      $("node-supervisor").classList.remove("thinking");
      setAgent(ev.agent, "working", "working...");
      break;
    case "agent-done":
      setAgent(ev.agent, "done", ev.summary, ev.ms);
      log("done", `<b>${label(ev.agent)}</b> done in ${(ev.ms / 1000).toFixed(1)}s: ${esc(ev.summary)}`);
      $("run-stats").textContent = `${ev.credits} Serper credits · ${Math.round((Date.now() - startedAt) / 1000)}s`;
      break;
    case "agent-error":
      setAgent(ev.agent, "failed", ev.message);
      log("bad", `<b>${label(ev.agent)}</b> failed: ${esc(ev.message)}`);
      break;
    case "plan":
      log("info", `Plan for <b>${esc(ev.plan.product)}</b>: ${ev.plan.searches.map((s) => `<code>${esc(s.q)}</code>`).join(" ")}`);
      break;
    case "tool":
      break;
    case "search":
      log("tool", ev.kind === "shopping"
        ? `🛒 Shopping search <code>${esc(ev.q)}</code>: ${ev.found} products (${ev.added} new)`
        : `🔎 Web search <code>${esc(ev.q)}</code>: ${ev.found} pages`);
      break;
    case "scrape":
      log("tool", `📄 Read <b>${esc(ev.domain)}</b>: ${ev.pricesSeen} prices on the page`);
      break;
    case "extracted":
      log("tool", `🏷️ ${ev.count} products pulled from <b>${esc(ev.store)}</b>`);
      break;
    case "warn":
      log("bad", `${label(ev.agent)}: ${esc(ev.message)}`);
      break;
    case "result":
      result = ev.result;
      renderResults();
      break;
    case "error":
      showError(`Search failed: ${ev.message}`);
      break;
    case "end":
      finish();
      break;
  }
}

function label(id) {
  return AGENTS.find((a) => a.id === id)?.name ?? id;
}

function renderAgents() {
  $("agents").innerHTML = AGENTS.map(
    (a, i) => `<div class="agent" id="node-${a.id}">
      <div class="node-name"><span class="num">${i + 2}</span>${a.name}</div>
      <div class="node-role">${a.role}</div>
      <div class="node-say"></div>
    </div>`
  ).join("");
}

function setAgent(id, status, text, ms) {
  const node = $(`node-${id}`);
  if (!node) return;
  node.classList.remove("working", "done", "failed");
  node.classList.add(status);
  node.querySelector(".node-say").textContent = ms ? `${text} (${(ms / 1000).toFixed(1)}s)` : text;
}

function log(kind, html) {
  const li = document.createElement("li");
  li.className = kind;
  li.innerHTML = `<span class="time">${Math.round((Date.now() - startedAt) / 1000)}s</span> ${html}`;
  $("log").appendChild(li);
  li.scrollIntoView({ block: "nearest" });
}

// ---- results ----

function renderResults() {
  const r = result;
  $("results").classList.remove("hidden");

  if (!r.products.length) {
    $("report-title").textContent = `Nothing found for "${r.query}"`;
    $("report-summary").textContent = "Try a different search.";
    $("picks").innerHTML = "";
  } else {
    const low = r.products[0].priceUsd;
    const high = r.products.at(-1).priceUsd;
    $("report-title").textContent = `${r.products.length} results for "${r.product}" · ${money(low)} – ${money(high)}`;
    $("report-summary").textContent = r.report?.summary ?? "";
    $("picks").innerHTML = (r.report?.picks ?? [])
      .map((pick) => {
        const p = r.products.find((x) => x.id === pick.id);
        if (!p) return "";
        return `<a class="pick" href="${esc(p.link)}" target="_blank" rel="noopener">
          <span class="pick-label">${esc(pick.label)}</span>
          ${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" />` : ""}
          <span class="pick-title">${esc(p.title)}</span>
          <span class="pick-price">${money(p.priceUsd)} <small>at ${esc(p.store)}</small></span>
          <span class="pick-why">${esc(pick.why)}</span>
        </a>`;
      })
      .join("");
  }

  const stores = [...new Set(r.products.map((p) => p.store))].sort();
  $("store-filter").innerHTML = `<option value="">All stores (${stores.length})</option>` +
    stores.map((s) => `<option>${esc(s)}</option>`).join("");

  renderRows();
  renderStores();

  $("removed-count").textContent = `(${r.rejected.length})`;
  $("removed").innerHTML = r.rejected
    .map((p) => `<li><b>${money(p.priceUsd)}</b> ${esc(p.title)} <span class="muted">· ${esc(p.store)} · ${esc(p.reason)}</span></li>`)
    .join("") || "<li class='muted'>Nothing removed.</li>";

  $("run-stats").textContent =
    `${r.searches.length} searches · ${r.pages.length} pages read · ${r.credits} Serper credits · ${Math.round((Date.now() - startedAt) / 1000)}s`;
}

function filtered() {
  const store = $("store-filter").value;
  const cond = $("condition-filter").value;
  const min = Number($("min").value) || 0;
  const max = Number($("max").value) || Infinity;
  const text = $("text-filter").value.trim().toLowerCase();

  const list = result.products.filter(
    (p) =>
      (!store || p.store === store) &&
      (!cond || p.condition === cond) &&
      p.priceUsd >= min &&
      p.priceUsd <= max &&
      (!text || `${p.title} ${p.model} ${p.brand}`.toLowerCase().includes(text))
  );

  const sort = $("sort").value;
  if (sort === "asc") list.sort((a, b) => a.priceUsd - b.priceUsd);
  if (sort === "desc") list.sort((a, b) => b.priceUsd - a.priceUsd);
  if (sort === "rating") list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.ratingCount ?? 0) - (a.ratingCount ?? 0));
  return list;
}

function renderRows() {
  const list = filtered();
  $("count").textContent = `(${list.length})`;
  $("rows").innerHTML = list
    .slice(0, shown)
    .map(
      (p, i) => `<tr>
        <td class="img">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" />` : `<span class="noimg">${i + 1}</span>`}</td>
        <td>
          <div class="title">${esc(p.title)}</div>
          <div class="sub">
            ${p.condition !== "unknown" && p.condition !== "new" ? `<span class="badge ${p.condition}">${p.condition}</span>` : ""}
            ${p.storesWithModel > 1 ? `<span class="badge multi">at ${p.storesWithModel} stores</span>` : ""}
            <span class="muted">${esc(p.source)}</span>
          </div>
        </td>
        <td><b>${esc(p.store)}</b>${p.seller ? `<div class="muted">${esc(p.seller)}</div>` : ""}</td>
        <td class="price">
          ${money(p.priceUsd)}
          ${p.originalPrice > p.price ? `<div class="was">${money(p.originalPrice)}</div>` : ""}
          ${p.discount ? `<div class="off">${esc(p.discount)}</div>` : ""}
        </td>
        <td>${p.rating ? `★ ${p.rating}<div class="muted">${(p.ratingCount ?? 0).toLocaleString()}</div>` : "<span class='muted'>–</span>"}</td>
        <td class="muted small">${esc(p.delivery ?? "")}</td>
        <td><a class="view" href="${esc(p.link)}" target="_blank" rel="noopener">View</a></td>
      </tr>`
    )
    .join("") || `<tr><td colspan="7" class="muted center">No products match these filters.</td></tr>`;

  $("more").classList.toggle("hidden", list.length <= shown);
  $("more").textContent = `Show more (${list.length - shown} left)`;
}

function renderStores() {
  $("stores").innerHTML = result.stores
    .map(
      (s) => `<div class="store">
        <div class="store-head">
          <h3>${esc(s.name)}</h3>
          ${s.bestFor ? `<span class="best">${esc(s.bestFor)}</span>` : ""}
        </div>
        <p>${esc(s.summary)}</p>
        <div class="store-stats">
          <span><b>${s.count}</b> listings</span>
          <span><b>${money(s.min)}</b> – ${money(s.max)}</span>
          ${s.onSale ? `<span><b>${s.onSale}</b> on sale</span>` : ""}
          ${s.avgRating ? `<span>★ ${s.avgRating}</span>` : ""}
        </div>
        <button class="ghost small" data-store="${esc(s.name)}">See their prices</button>
      </div>`
    )
    .join("");

  $("stores").querySelectorAll("button[data-store]").forEach((b) =>
    b.addEventListener("click", () => {
      $("store-filter").value = b.dataset.store;
      shown = PAGE;
      renderRows();
      $("sort").scrollIntoView({ behavior: "smooth", block: "center" });
    })
  );
}

["sort", "store-filter", "condition-filter", "min", "max", "text-filter"].forEach((id) =>
  $(id).addEventListener("input", () => {
    shown = PAGE;
    if (result) renderRows();
  })
);

$("more").addEventListener("click", () => {
  shown += PAGE;
  renderRows();
});
