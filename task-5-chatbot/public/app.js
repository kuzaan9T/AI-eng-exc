const messagesEl = document.getElementById("messages");
const form = document.getElementById("form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const clearBtn = document.getElementById("clear");
const errorEl = document.getElementById("error");
const errorText = document.getElementById("error-text");

let busy = false;
let errorTimer;

// ---------- helpers ----------

function getSessionId() {
  let id = null;
  try {
    id = localStorage.getItem("sessionId");
  } catch {}
  if (!id) {
    id = crypto.randomUUID();
    try {
      localStorage.setItem("sessionId", id);
    } catch {}
  }
  return id;
}
const sessionId = getSessionId();

// small helper to build elements without innerHTML (keeps user/api text safe)
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

async function api(url, options = {}) {
  let res;
  try {
    res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...options });
  } catch {
    throw new Error("Can't reach the server. Is it running?");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function showError(message) {
  errorText.textContent = message;
  errorEl.hidden = false;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => (errorEl.hidden = true), 6000);
}
document.getElementById("error-close").onclick = () => (errorEl.hidden = true);

function scrollDown() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setBusy(value) {
  busy = value;
  sendBtn.disabled = value;
  input.disabled = value;
  clearBtn.disabled = value;
}

// ---------- result renderers ----------

function renderTable(result) {
  const box = el("div", { class: "result" });

  function draw(data) {
    box.replaceChildren();
    box.append(el("div", { class: "result-title" }, `${data.collection} (${data.total} result${data.total === 1 ? "" : "s"})`));

    if (!data.rows.length) {
      box.append(el("p", { class: "muted" }, "Nothing matched that."));
      return;
    }

    const table = el(
      "table",
      {},
      el("thead", {}, el("tr", {}, data.columns.map((c) => el("th", {}, c.replace(/_/g, " "))))),
      el(
        "tbody",
        {},
        data.rows.map((row) =>
          el("tr", {}, data.columns.map((c) => el("td", { class: c === "description" || c === "comment" ? "desc" : "" }, String(row[c] ?? ""))))
        )
      )
    );
    box.append(el("div", { class: "table-wrap" }, table));

    if (data.totalPages > 1) {
      const prev = el("button", { class: "btn btn-secondary", type: "button", disabled: data.page <= 1 }, "Prev");
      const next = el("button", { class: "btn btn-secondary", type: "button", disabled: data.page >= data.totalPages }, "Next");

      const goTo = async (page) => {
        box.classList.add("loading");
        try {
          draw(await api("/api/query", { method: "POST", body: JSON.stringify({ query: data.query, page }) }));
        } catch (err) {
          showError(err.message);
        } finally {
          box.classList.remove("loading");
        }
      };
      prev.onclick = () => goTo(data.page - 1);
      next.onclick = () => goTo(data.page + 1);

      box.append(el("div", { class: "pager" }, prev, el("span", {}, `Page ${data.page} of ${data.totalPages}`), next));
    }
  }

  draw(result);
  return box;
}

function poster(url, title) {
  if (!url) return el("div", { class: "poster no-poster" }, "No poster");
  const img = el("img", { class: "poster", src: url, alt: `${title} poster`, loading: "lazy" });
  img.onerror = () => img.replaceWith(el("div", { class: "poster no-poster" }, "No poster"));
  return img;
}

function renderMovie(result) {
  const m = result.movie;
  const meta = [m.year, m.rated, m.runtime, m.genre].filter(Boolean).join(" · ");
  return el(
    "div",
    { class: "result" },
    result.partialMatch && el("div", { class: "muted" }, "Closest match for your search:"),
    el(
      "div",
      { class: "movie-card" },
      poster(m.poster, m.title),
      el(
        "div",
        { class: "movie-info" },
        el("h3", {}, m.title),
        el("div", { class: "meta" }, meta),
        m.plot && el("p", {}, m.plot),
        m.director && el("p", {}, el("b", {}, "Director: "), m.director),
        m.cast && el("p", {}, el("b", {}, "Cast: "), m.cast),
        m.ratings.length > 0 && el("div", { class: "ratings" }, m.ratings.map((r) => el("span", { class: "tag" }, `${r.source}: ${r.value}`)))
      )
    )
  );
}

function renderMovies(result) {
  return el(
    "div",
    { class: "result" },
    el("div", { class: "result-title" }, result.title),
    el(
      "div",
      { class: "movie-grid" },
      result.movies.map((m) =>
        el(
          "div",
          { class: "movie-tile" },
          poster(m.poster, m.title),
          el("div", { class: "title" }, m.title),
          el("div", { class: "muted" }, [m.year, m.rating && `★ ${m.rating}`].filter(Boolean).join(" · "))
        )
      )
    )
  );
}

const votedJokes = new Set();

function renderJokeCard(joke) {
  const up = el("button", { type: "button", title: "Thumbs up" }, `👍 ${joke.up}`);
  const down = el("button", { type: "button", title: "Thumbs down" }, `👎 ${joke.down}`);

  const vote = async (dir) => {
    up.disabled = down.disabled = true;
    try {
      const updated = await api(`/api/jokes/${joke.id}/rate`, { method: "POST", body: JSON.stringify({ vote: dir }) });
      up.textContent = `👍 ${updated.up}`;
      down.textContent = `👎 ${updated.down}`;
      votedJokes.add(joke.id);
    } catch (err) {
      showError(err.message);
      up.disabled = down.disabled = false;
    }
  };
  up.onclick = () => vote("up");
  down.onclick = () => vote("down");
  if (votedJokes.has(joke.id)) up.disabled = down.disabled = true;

  return el(
    "div",
    { class: "result joke-card" },
    el("p", { class: "joke-text" }, joke.text),
    el(
      "div",
      { class: "joke-footer" },
      el("div", {}, el("span", { class: "tag" }, joke.category), " ", joke.source === "database" && el("span", { class: "tag" }, "saved")),
      el("div", { class: "votes" }, up, down)
    )
  );
}

function renderJokes(result) {
  if (!result.jokes.length) {
    return el("div", { class: "result" }, el("p", { class: "muted" }, `No jokes found for that, try another word.`));
  }
  return el(
    "div",
    { class: "result" },
    el("div", { class: "result-title" }, result.title),
    el("div", { class: "joke-list" }, result.jokes.map(renderJokeCard))
  );
}

function renderResult(r) {
  const parts = [];
  if (r.notice) parts.push(el("div", { class: "notice" }, r.notice));

  switch (r.type) {
    case "table":
      parts.push(renderTable(r));
      break;
    case "movie":
      parts.push(renderMovie(r));
      break;
    case "movies":
      parts.push(renderMovies(r));
      break;
    case "joke":
      parts.push(renderJokeCard(r.joke));
      break;
    case "jokes":
      parts.push(renderJokes(r));
      break;
    case "notice":
      parts.push(el("div", { class: "notice" }, r.message));
      break;
    case "error":
      parts.push(el("div", { class: "error-result" }, r.message));
      break;
  }
  return parts;
}

// ---------- chat ----------

function addMessage(role, text, results = []) {
  messagesEl.querySelector(".welcome")?.remove();
  const wrap = el("div", { class: `msg ${role}` });
  if (text) wrap.append(el("div", { class: "bubble" }, text));
  for (const r of results) wrap.append(...renderResult(r));
  messagesEl.append(wrap);
  scrollDown();
}

function showWelcome() {
  messagesEl.replaceChildren(
    el("div", { class: "welcome" }, el("p", {}, "Hi! Ask me about movies in the database, any film on OMDb, or ask for a joke."), el("p", {}, "Try one of the suggestions below."))
  );
}

function addLoader() {
  const loader = el("div", { class: "msg assistant" }, el("div", { class: "bubble typing", "aria-label": "Loading" }, el("span"), el("span"), el("span")));
  messagesEl.append(loader);
  scrollDown();
  return loader;
}

async function send(text) {
  text = text.trim();
  if (!text || busy) return;
  if (text.length > 1000) return showError("Message is too long (max 1000 characters)");

  input.value = "";
  addMessage("user", text);
  setBusy(true);
  const loader = addLoader();

  try {
    const data = await api("/api/chat", { method: "POST", body: JSON.stringify({ sessionId, message: text }) });
    loader.remove();
    addMessage("assistant", data.reply, data.results);
  } catch (err) {
    loader.remove();
    addMessage("assistant", "", [{ type: "error", message: err.message }]);
  } finally {
    setBusy(false);
    input.focus();
  }
}

form.onsubmit = (e) => {
  e.preventDefault();
  send(input.value);
};

document.querySelectorAll("#suggestions button").forEach((btn) => {
  btn.onclick = () => send(btn.textContent);
});

clearBtn.onclick = async () => {
  if (busy) return;
  setBusy(true);
  try {
    await api(`/api/history/${sessionId}`, { method: "DELETE" });
    showWelcome();
  } catch (err) {
    showError(err.message);
  } finally {
    setBusy(false);
  }
};

async function loadHistory() {
  showWelcome();
  try {
    const { messages } = await api(`/api/history/${sessionId}`);
    for (const m of messages) addMessage(m.role, m.content, m.results);
  } catch (err) {
    showError(err.message);
  }
}

loadHistory();
