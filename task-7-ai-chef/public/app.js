// ---------- state ----------

let ingredients = [];
let results = []; // recipes from the last search
let favorites = [];
let shopping = [];

const $ = (id) => document.getElementById(id);

// ---------- helpers ----------

// builds an element. children can be strings, elements or arrays
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

async function api(url, options = {}) {
  let res;
  try {
    res = await fetch(url, {
      ...options,
      headers: { "Content-Type": "application/json" },
      body: options.body && JSON.stringify(options.body),
    });
  } catch {
    throw new Error("Can't reach the server. Is it running?");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

let toastTimer;
function toast(message, isError = false) {
  const t = $("toast");
  t.textContent = message;
  t.className = "toast" + (isError ? " error" : "");
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

const missingOf = (recipe) => recipe.ingredients.filter((i) => !i.have);

// ---------- tabs ----------

function showView(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== `view-${name}`));
  if (name === "favorites") renderFavorites();
  if (name === "shopping") renderShopping();
}
document.querySelectorAll(".tab").forEach((t) => (t.onclick = () => showView(t.dataset.view)));

function updateCounts() {
  $("fav-count").textContent = favorites.length || "";
  $("shop-count").textContent = shopping.filter((i) => !i.checked).length || "";
}

// ---------- ingredient chips ----------

const chipsEl = $("chips");
const ingInput = $("ingredient-input");

function renderChips() {
  chipsEl.querySelectorAll(".chip").forEach((c) => c.remove());
  for (const name of ingredients) {
    const chip = el(
      "span",
      { class: "chip" },
      name,
      el("button", { type: "button", title: `Remove ${name}`, onclick: () => removeIngredient(name) }, "×")
    );
    chipsEl.insertBefore(chip, ingInput);
  }
}

function addIngredients(list) {
  let added = 0;
  for (let name of list) {
    name = name.trim().toLowerCase();
    if (!name || name.length > 50 || ingredients.includes(name) || ingredients.length >= 30) continue;
    ingredients.push(name);
    added++;
  }
  renderChips();
  return added;
}

function removeIngredient(name) {
  ingredients = ingredients.filter((i) => i !== name);
  renderChips();
}

ingInput.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === ",") && ingInput.value.trim()) {
    e.preventDefault();
    addIngredients(ingInput.value.split(","));
    ingInput.value = "";
  } else if (e.key === "Backspace" && !ingInput.value && ingredients.length) {
    removeIngredient(ingredients.at(-1));
  }
});
// pasting "eggs, milk, cheese" adds all of them
ingInput.addEventListener("paste", (e) => {
  const text = e.clipboardData.getData("text");
  if (text.includes(",")) {
    e.preventDefault();
    addIngredients(text.split(","));
  }
});
chipsEl.onclick = () => ingInput.focus();

// ---------- fridge photo ----------

// shrink the photo before sending it (phone photos are huge)
function resizeImage(file, maxSize = 1024) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => reject(new Error("Couldn't open that image"));
    img.src = URL.createObjectURL(file);
  });
}

$("photo-input").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;

  const status = $("photo-status");
  try {
    const dataUrl = await resizeImage(file);
    status.replaceChildren(el("img", { src: dataUrl, alt: "Your photo" }), el("span", { class: "spinner" }), "Looking for ingredients...");

    const { ingredients: found } = await api("/api/detect", { method: "POST", body: { image: dataUrl } });
    const added = addIngredients(found);
    status.replaceChildren(
      el("img", { src: dataUrl, alt: "Your photo" }),
      found.length ? `Found ${found.length} ingredients (${added} new)` : "Couldn't spot any food in that photo"
    );
  } catch (err) {
    status.replaceChildren();
    toast(err.message, true);
  }
};

// ---------- search ----------

$("find").onclick = async () => {
  if (ingInput.value.trim()) {
    addIngredients(ingInput.value.split(","));
    ingInput.value = "";
  }
  if (!ingredients.length) {
    toast("Add at least one ingredient first", true);
    ingInput.focus();
    return;
  }

  const btn = $("find");
  btn.disabled = true;
  btn.replaceChildren(el("span", { class: "spinner" }), "Cooking up ideas...");

  const box = $("results");
  box.replaceChildren(
    el("p", { class: "loading-msg" }, "Thinking about what you can make..."),
    el("div", { class: "grid" }, [1, 2, 3].map(() => el("div", { class: "skeleton" }, el("div", { class: "shimmer" }))))
  );
  box.scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const data = await api("/api/recipes", {
      method: "POST",
      body: { ingredients, diet: $("diet").value, maxTime: Number($("max-time").value), servings: Number($("servings").value) },
    });
    results = data.recipes;
    box.replaceChildren(el("h2", { class: "results-title" }, "Here's what you can make"), el("div", { class: "grid" }, results.map(recipeCard)));

    // dish pictures load one by one in the background
    results.forEach(loadImage);
  } catch (err) {
    box.replaceChildren(el("div", { class: "error-box" }, err.message));
  } finally {
    btn.disabled = false;
    btn.textContent = "Find recipes";
  }
};

// ---------- recipe cards ----------

const imageRequests = new Map();

// generates the dish picture once and updates every place it's shown
function loadImage(recipe) {
  if (recipe.imageUrl) return Promise.resolve(recipe.imageUrl);
  if (!imageRequests.has(recipe._id)) {
    const req = api(`/api/recipes/${recipe._id}/image`, { method: "POST" })
      .then(({ imageUrl }) => {
        recipe.imageUrl = imageUrl;
        // same recipe may also be in favorites
        for (const r of [...results, ...favorites]) if (r._id === recipe._id) r.imageUrl = imageUrl;
        document.querySelectorAll(`[data-img="${recipe._id}"]`).forEach((box) => fillImage(box, imageUrl, recipe.title));
        return imageUrl;
      })
      .catch(() => {
        document.querySelectorAll(`[data-img="${recipe._id}"]`).forEach((box) => box.replaceChildren(el("div", { class: "shimmer", style: "animation:none" }, "🍽️")));
        imageRequests.delete(recipe._id);
      });
    imageRequests.set(recipe._id, req);
  }
  return imageRequests.get(recipe._id);
}

function fillImage(box, url, title) {
  box.replaceChildren(el("img", { src: url, alt: title, loading: "lazy" }));
}

function imageBox(recipe, className) {
  const box = el("div", { class: className, "data-img": recipe._id });
  if (recipe.imageUrl) fillImage(box, recipe.imageUrl, recipe.title);
  else box.append(el("div", { class: "shimmer" }, "Plating your dish..."));
  return box;
}

function metaPills(recipe) {
  const missing = missingOf(recipe).length;
  return el(
    "div",
    { class: "meta" },
    el("span", { class: "pill" }, `⏱ ${recipe.timeMinutes} min`),
    el("span", { class: "pill" }, recipe.difficulty),
    el("span", { class: "pill" }, `${recipe.caloriesPerServing} kcal`),
    missing ? el("span", { class: "pill missing" }, `Missing ${missing}`) : el("span", { class: "pill ok" }, "You have everything")
  );
}

function recipeCard(recipe) {
  return el(
    "button",
    { class: "card", type: "button", onclick: () => openRecipe(recipe) },
    imageBox(recipe, "card-img"),
    el("div", { class: "card-body" }, el("h3", {}, recipe.title), el("p", {}, recipe.description), metaPills(recipe))
  );
}

// ---------- recipe details ----------

function closeModal() {
  $("modal").hidden = true;
  $("modal-content").replaceChildren(); // also stops any audio
  document.body.style.overflow = "";
}
$("modal-close").onclick = closeModal;
$("modal").onclick = (e) => e.target.id === "modal" && closeModal();
document.addEventListener("keydown", (e) => e.key === "Escape" && closeModal());

function openRecipe(recipe) {
  const missing = missingOf(recipe);

  const favBtn = el("button", { class: "btn btn-light", type: "button" });
  const setFav = () => {
    favBtn.textContent = recipe.favorite ? "♥ Saved" : "♡ Save";
    favBtn.classList.toggle("saved", !!recipe.favorite);
  };
  setFav();
  favBtn.onclick = async () => {
    try {
      const { favorite } = await api(`/api/recipes/${recipe._id}/favorite`, { method: "PUT", body: { favorite: !recipe.favorite } });
      recipe.favorite = favorite;
      favorites = favorite ? [recipe, ...favorites.filter((f) => f._id !== recipe._id)] : favorites.filter((f) => f._id !== recipe._id);
      setFav();
      updateCounts();
      if (!$("view-favorites").hidden) renderFavorites();
      toast(favorite ? "Saved to favorites" : "Removed from favorites");
    } catch (err) {
      toast(err.message, true);
    }
  };

  const audioSlot = el("div", { style: "width:100%" });
  const listenBtn = el("button", { class: "btn btn-light", type: "button" }, "🔊 Read aloud");
  listenBtn.onclick = async () => {
    listenBtn.disabled = true;
    listenBtn.replaceChildren(el("span", { class: "spinner" }), "Getting the chef ready...");
    try {
      if (!recipe.audioUrl) recipe.audioUrl = (await api(`/api/recipes/${recipe._id}/audio`, { method: "POST" })).audioUrl;
      const audio = el("audio", { controls: true, src: recipe.audioUrl });
      audioSlot.replaceChildren(audio);
      audio.play().catch(() => {});
      listenBtn.remove();
    } catch (err) {
      toast(err.message, true);
      listenBtn.disabled = false;
      listenBtn.textContent = "🔊 Read aloud";
    }
  };

  const shopBtn = el("button", { class: "btn btn-light", type: "button", disabled: !missing.length }, missing.length ? `🛒 Add ${missing.length} missing to list` : "🛒 Nothing missing");
  shopBtn.onclick = async () => {
    try {
      const { added } = await api("/api/shopping", {
        method: "POST",
        body: { items: missing.map((i) => ({ name: i.name, amount: i.amount, recipeTitle: recipe.title })) },
      });
      await loadShopping();
      toast(added ? `Added ${added} item${added === 1 ? "" : "s"} to your shopping list` : "Already on your shopping list");
    } catch (err) {
      toast(err.message, true);
    }
  };

  $("modal-content").replaceChildren(
    imageBox(recipe, "detail-img"),
    el(
      "div",
      { class: "detail" },
      el("h2", {}, recipe.title),
      metaPills(recipe),
      el("p", { class: "desc" }, `${recipe.description} ${recipe.cuisine ? `(${recipe.cuisine}, serves ${recipe.servings})` : ""}`),
      el("div", { class: "actions" }, favBtn, listenBtn, shopBtn, audioSlot),
      el(
        "div",
        { class: "detail-cols" },
        el(
          "div",
          {},
          el("h3", {}, "Ingredients"),
          el(
            "ul",
            { class: "ing-list" },
            recipe.ingredients.map((i) =>
              el("li", { class: i.have ? "have" : "need", title: i.have ? "You have this" : "You need to buy this" },
                el("span", { class: "mark" }, i.have ? "✓" : "+"),
                el("span", {}, el("span", { class: "amount" }, `${i.amount} `), i.name)
              )
            )
          )
        ),
        el("div", {}, el("h3", {}, "Steps"), el("ol", { class: "steps" }, recipe.steps.map((s) => el("li", {}, el("span", {}, s)))))
      ),
      recipe.tip && el("div", { class: "tip" }, el("b", {}, "Chef's tip: "), recipe.tip)
    )
  );

  $("modal").hidden = false;
  $("modal").scrollTop = 0;
  document.body.style.overflow = "hidden";
  loadImage(recipe);
}

// ---------- favorites ----------

async function loadFavorites() {
  try {
    favorites = await api("/api/favorites");
  } catch {
    favorites = [];
  }
  updateCounts();
}

function renderFavorites() {
  const box = $("favorites");
  if (!favorites.length) {
    box.replaceChildren(el("div", { class: "empty" }, el("div", { class: "big" }, "♡"), el("p", {}, "No favorites yet. Open a recipe and tap Save.")));
    return;
  }
  box.replaceChildren(el("div", { class: "grid" }, favorites.map(recipeCard)));
}

// ---------- shopping list ----------

async function loadShopping() {
  try {
    shopping = await api("/api/shopping");
  } catch {
    shopping = [];
  }
  updateCounts();
  if (!$("view-shopping").hidden) renderShopping();
}

function renderShopping() {
  const list = $("shopping");
  list.replaceChildren(
    ...shopping.map((item) => {
      const box = el("input", { type: "checkbox", checked: item.checked, "aria-label": `Bought ${item.name}` });
      box.onchange = async () => {
        try {
          await api(`/api/shopping/${item._id}`, { method: "PATCH", body: { checked: box.checked } });
          item.checked = box.checked;
          li.classList.toggle("done", item.checked);
          updateCounts();
        } catch (err) {
          box.checked = !box.checked;
          toast(err.message, true);
        }
      };
      const del = el("button", { class: "del", type: "button", title: "Remove" }, "×");
      del.onclick = async () => {
        try {
          await api(`/api/shopping/${item._id}`, { method: "DELETE" });
          shopping = shopping.filter((i) => i !== item);
          renderShopping();
          updateCounts();
        } catch (err) {
          toast(err.message, true);
        }
      };
      const li = el(
        "li",
        { class: item.checked ? "done" : "" },
        box,
        el("div", { class: "info" }, el("div", { class: "name" }, `${item.name}${item.amount ? ` (${item.amount})` : ""}`), item.recipeTitle && el("div", { class: "from" }, `for ${item.recipeTitle}`)),
        del
      );
      return li;
    })
  );

  const empty = list.parentElement.querySelector(".empty");
  if (!shopping.length && !empty) {
    list.after(el("div", { class: "empty" }, el("div", { class: "big" }, "🛒"), el("p", {}, "Your shopping list is empty. Missing ingredients from recipes end up here.")));
  } else if (shopping.length && empty) {
    empty.remove();
  }
  $("clear-checked").disabled = !shopping.some((i) => i.checked);
}

$("clear-checked").onclick = async () => {
  try {
    await api("/api/shopping", { method: "DELETE" });
    shopping = shopping.filter((i) => !i.checked);
    renderShopping();
  } catch (err) {
    toast(err.message, true);
  }
};

// ---------- start ----------

loadFavorites();
loadShopping();
ingInput.focus();
