const listEl = document.getElementById("conv-list");
const messagesEl = document.getElementById("messages");
const inner = document.getElementById("messages-inner");
const titleEl = document.getElementById("chat-title");
const form = document.getElementById("form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("overlay");

let currentId = new URLSearchParams(location.search).get("id");
let conversations = [];
let busy = false;

// ---------- helpers ----------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderMarkdown(target, text) {
  // marked + DOMPurify come from the cdn. if they didn't load, show plain text
  if (window.marked && window.DOMPurify) {
    target.innerHTML = DOMPurify.sanitize(marked.parse(text));
  } else {
    target.textContent = text;
  }
}

function timeAgo(date) {
  const s = Math.floor((Date.now() - new Date(date)) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return new Date(date).toLocaleDateString();
}

async function api(url, options) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new Error("Can't reach the server. Is it running?");
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return res;
}

function scrollDown() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setBusy(value) {
  busy = value;
  sendBtn.disabled = value;
  input.disabled = value;
}

function closeSidebar() {
  sidebar.classList.remove("open");
  overlay.classList.remove("show");
}

// ---------- sidebar ----------

function renderSidebar() {
  listEl.replaceChildren();
  if (!conversations.length) {
    listEl.append(el("li", "conv-empty", "No conversations yet"));
    return;
  }

  for (const c of conversations) {
    const li = el("li", "conv-item" + (c._id === currentId ? " active" : ""));
    const title = el("div", "conv-title", c.title);
    const date = el("span", "conv-date", timeAgo(c.updatedAt));
    const del = el("button", "conv-delete", "×");
    del.type = "button";
    del.title = "Delete conversation";

    li.onclick = () => openConversation(c._id);
    del.onclick = async (e) => {
      e.stopPropagation();
      if (!confirm(`Delete "${c.title}"?`)) return;
      try {
        await api(`/api/conversations/${c._id}`, { method: "DELETE" });
        conversations = conversations.filter((x) => x._id !== c._id);
        if (c._id === currentId) startNew();
        else renderSidebar();
      } catch (err) {
        alert(err.message);
      }
    };

    li.append(title, date, del);
    listEl.append(li);
  }
}

async function loadConversations() {
  try {
    conversations = await (await api("/api/conversations")).json();
  } catch {
    conversations = [];
  }
  renderSidebar();
}

// ---------- messages ----------

function addMessage(role) {
  const row = el("div", `msg ${role}`);
  const avatar = el("div", role === "user" ? "avatar" : "avatar bot", role === "user" ? "U" : "AI");
  const bubble = el("div", "bubble");
  row.append(avatar, bubble);
  inner.append(row);
  return bubble;
}

function addImage(bubble, url, prompt) {
  const wrap = el("div", "gen-image");
  const link = el("a");
  link.href = url;
  link.target = "_blank";
  const img = el("img");
  img.src = url;
  img.alt = prompt || "Generated image";
  img.loading = "lazy";
  img.onload = scrollDown;
  link.append(img);

  const caption = el("div", "caption");
  const download = el("a", "", "Download");
  download.href = url;
  download.download = "image.png";
  caption.append(prompt ? `${prompt} · ` : "", download);

  wrap.append(link, caption);
  bubble.append(wrap);
}

function renderSaved(m) {
  const bubble = addMessage(m.role);
  if (m.role === "user") {
    bubble.textContent = m.content;
    return;
  }
  const text = el("div");
  renderMarkdown(text, m.content || "");
  bubble.append(text);
  if (m.imageUrl) addImage(bubble, m.imageUrl, m.imagePrompt);
}

function showEmpty() {
  inner.replaceChildren();
  const box = el("div", "empty");
  box.append(el("div", "avatar lg", "AI"), el("h2", "", "How can I help you today?"), el("p", "", "Ask me anything, or describe an image and I'll create it."));

  const ideas = [
    ["Ask", "What is Python?"],
    ["Ask", "Explain how the internet works simply"],
    ["Image", "Generate an image of a cat astronaut floating in space"],
    ["Image", "Create a logo for a coffee shop called Moonbean"],
  ];
  const grid = el("div", "suggestions");
  for (const [kind, text] of ideas) {
    const b = el("button");
    b.type = "button";
    b.append(el("small", "", kind), text);
    b.onclick = () => send(text);
    grid.append(b);
  }
  box.append(grid);
  inner.append(box);
}

async function openConversation(id, push = true) {
  closeSidebar();
  if (busy) return;
  try {
    const data = await (await api(`/api/conversations/${id}`)).json();
    currentId = id;
    if (push) history.pushState({}, "", `?id=${id}`);
    titleEl.textContent = data.conversation.title;
    inner.replaceChildren();
    data.messages.forEach(renderSaved);
    if (!data.messages.length) showEmpty();
    renderSidebar();
    scrollDown();
  } catch (err) {
    alert(err.message);
    startNew();
  }
}

function startNew(push = true) {
  closeSidebar();
  currentId = null;
  if (push) history.pushState({}, "", "chat.html");
  titleEl.textContent = "New Conversation";
  showEmpty();
  renderSidebar();
  input.focus();
}

// ---------- sending + streaming ----------

async function send(text) {
  text = text.trim();
  if (!text || busy) return;

  setBusy(true);
  input.value = "";
  input.style.height = "";

  try {
    // first message of a new chat -> create the conversation
    if (!currentId) {
      const conv = await (await api("/api/conversations", { method: "POST" })).json();
      currentId = conv._id;
      history.pushState({}, "", `?id=${currentId}`);
      conversations.unshift(conv);
      inner.replaceChildren();
    }

    addMessage("user").textContent = text;
    const bubble = addMessage("assistant");
    const textEl = el("div");
    const typing = el("div", "typing");
    typing.append(el("span"), el("span"), el("span"));
    bubble.append(textEl, typing);
    scrollDown();

    const res = await api(`/api/conversations/${currentId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text }),
    });

    let answer = "";
    let imageLoader = null;
    const conv = conversations.find((c) => c._id === currentId);

    const handle = (event) => {
      if (event.type === "text") {
        typing.remove();
        answer += event.delta;
        renderMarkdown(textEl, answer);
      } else if (event.type === "title") {
        titleEl.textContent = event.title;
        if (conv) conv.title = event.title;
        renderSidebar();
      } else if (event.type === "image_start") {
        typing.remove();
        imageLoader = el("div", "image-loading", "Generating image...");
        bubble.append(imageLoader);
      } else if (event.type === "image") {
        imageLoader?.remove();
        addImage(bubble, event.url, event.prompt);
      } else if (event.type === "error") {
        typing.remove();
        imageLoader?.remove();
        bubble.append(el("div", "error-msg", event.message));
      } else if (event.type === "done") {
        typing.remove();
        if (conv) conv.updatedAt = new Date().toISOString();
      }
      scrollDown();
    };

    // read the server-sent events from the stream
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop();
      for (const part of parts) {
        if (part.startsWith("data: ")) handle(JSON.parse(part.slice(6)));
      }
    }
    typing.remove();

    // move this chat to the top of the sidebar
    conversations.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    renderSidebar();
  } catch (err) {
    const bubble = inner.querySelector(".msg.assistant:last-child .bubble") || addMessage("assistant");
    bubble.querySelector(".typing")?.remove();
    bubble.append(el("div", "error-msg", err.message));
  } finally {
    setBusy(false);
    input.focus();
  }
}

form.onsubmit = (e) => {
  e.preventDefault();
  send(input.value);
};

// enter sends, shift+enter = new line
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    send(input.value);
  }
});

// grow the textarea with the text
input.addEventListener("input", () => {
  input.style.height = "";
  input.style.height = Math.min(input.scrollHeight, 160) + "px";
});

document.getElementById("new-chat").onclick = () => startNew();
document.getElementById("menu").onclick = () => {
  sidebar.classList.add("open");
  overlay.classList.add("show");
};
overlay.onclick = closeSidebar;

window.addEventListener("popstate", () => {
  const id = new URLSearchParams(location.search).get("id");
  if (id) openConversation(id, false);
  else startNew(false);
});

// ---------- start ----------

(async () => {
  await loadConversations();
  if (currentId) await openConversation(currentId, false);
  else showEmpty();
})();
