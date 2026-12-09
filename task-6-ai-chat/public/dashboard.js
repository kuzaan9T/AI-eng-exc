function timeAgo(date) {
  const s = Math.floor((Date.now() - new Date(date)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(date).toLocaleDateString();
}

async function load() {
  const recent = document.getElementById("recent");
  try {
    const [stats, conversations] = await Promise.all([
      fetch("/api/stats").then((r) => r.json()),
      fetch("/api/conversations").then((r) => r.json()),
    ]);

    document.getElementById("stat-conversations").textContent = stats.conversations;
    document.getElementById("stat-messages").textContent = stats.messages;
    document.getElementById("stat-images").textContent = stats.images;

    if (!conversations.length) {
      recent.innerHTML = '<p style="color:var(--muted)">No conversations yet. Start a new one!</p>';
      return;
    }
    for (const c of conversations.slice(0, 12)) {
      const a = document.createElement("a");
      a.href = `chat.html?id=${c._id}`;
      const t = document.createElement("div");
      t.className = "t";
      t.textContent = c.title;
      const d = document.createElement("div");
      d.className = "d";
      d.textContent = timeAgo(c.updatedAt);
      a.append(t, d);
      recent.append(a);
    }
  } catch {
    recent.innerHTML = '<p style="color:var(--error-text)">Couldn\'t load conversations. Is the server running?</p>';
  }
}

load();
