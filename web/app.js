const CONFIG_STORAGE_KEY = "laterbox_supabase_config";

const state = {
  config: null,
  client: null,
  session: null,
  videos: [],
  categories: [],
  statusFilter: "pending", // "pending" | "watched" | "all"
  tagFilter: "ALL",
  searchQuery: "",
  activePlayerVideoId: null,
  isCreatingCategory: false,
};

const els = {
  btnOpenAdd: document.getElementById("btn-open-add"),
  userEmail: document.getElementById("user-email"),
  btnOpenConfig: document.getElementById("btn-open-config"),
  btnLogout: document.getElementById("btn-logout"),

  viewConfig: document.getElementById("view-config"),
  viewLogin: document.getElementById("view-login"),
  viewDashboard: document.getElementById("view-dashboard"),

  formConfig: document.getElementById("form-config"),
  cfgUrl: document.getElementById("cfg-url"),
  cfgKey: document.getElementById("cfg-key"),
  btnConfigCancel: document.getElementById("btn-config-cancel"),
  configFeedback: document.getElementById("config-feedback"),

  formLogin: document.getElementById("form-login"),
  loginEmail: document.getElementById("login-email"),
  loginPassword: document.getElementById("login-password"),
  btnLogin: document.getElementById("btn-login"),
  loginFeedback: document.getElementById("login-feedback"),

  tabs: Array.from(document.querySelectorAll(".tab")),
  countPending: document.getElementById("count-pending"),
  countWatched: document.getElementById("count-watched"),
  countAll: document.getElementById("count-all"),
  searchInput: document.getElementById("search-input"),
  tagFilters: document.getElementById("tag-filters"),
  dashboardFeedback: document.getElementById("dashboard-feedback"),
  loadingState: document.getElementById("loading-state"),
  emptyState: document.getElementById("empty-state"),
  emptyMessage: document.getElementById("empty-message"),
  videosGrid: document.getElementById("videos-grid"),

  modalPlayer: document.getElementById("modal-player"),
  playerTitle: document.getElementById("player-title"),
  playerIframe: document.getElementById("player-iframe"),
  playerExternalLink: document.getElementById("player-external-link"),
  playerToggleWatched: document.getElementById("player-toggle-watched"),

  modalAdd: document.getElementById("modal-add"),
  formAdd: document.getElementById("form-add"),
  addUrl: document.getElementById("add-url"),
  addTitle: document.getElementById("add-title"),
  addTag: document.getElementById("add-tag"),
  addNote: document.getElementById("add-note"),
  addFeedback: document.getElementById("add-feedback"),
  btnAddSubmit: document.getElementById("btn-add-submit"),
  addChipsContainer: document.getElementById("add-chips"),
};

// --- Helpers ---
function showFeedback(el, message, type = "error") {
  el.textContent = message;
  el.className = `feedback ${type}`;
  el.classList.remove("hidden");
}

function hideFeedback(el) {
  el.textContent = "";
  el.className = "feedback hidden";
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveConfig(config) {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
}

function normalizeUrl(rawUrl) {
  const parsed = new URL(rawUrl.trim());
  return parsed.origin;
}

function extractYouTubeId(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      return url.pathname.split("/").filter(Boolean)[0] || null;
    }

    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      if (url.pathname === "/watch") {
        return url.searchParams.get("v");
      }
      const parts = url.pathname.split("/").filter(Boolean);
      if (["shorts", "embed", "live"].includes(parts[0]) && parts[1]) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getHostname(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

function formatDate(isoString) {
  if (!isoString) return "";
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(isoString));
  } catch {
    return "";
  }
}

function updateTopbar() {
  const email = state.session?.user?.email;
  if (email) {
    els.userEmail.textContent = email;
    els.userEmail.classList.remove("hidden");
    els.btnLogout.classList.remove("hidden");
    els.btnOpenAdd.classList.remove("hidden");
  } else {
    els.userEmail.textContent = "";
    els.userEmail.classList.add("hidden");
    els.btnLogout.classList.add("hidden");
    els.btnOpenAdd.classList.add("hidden");
  }
}

function showView(name) {
  els.viewConfig.classList.add("hidden");
  els.viewLogin.classList.add("hidden");
  els.viewDashboard.classList.add("hidden");

  hideFeedback(els.configFeedback);
  hideFeedback(els.loginFeedback);
  hideFeedback(els.dashboardFeedback);

  if (name === "config") els.viewConfig.classList.remove("hidden");
  if (name === "login") els.viewLogin.classList.remove("hidden");
  if (name === "dashboard") els.viewDashboard.classList.remove("hidden");

  updateTopbar();
}

// --- Supabase Client ---
function initSupabaseClient(config) {
  if (!window.supabase?.createClient) {
    throw new Error("Biblioteca @supabase/supabase-js não carregada.");
  }
  state.client = window.supabase.createClient(config.url, config.anonKey);
}

async function fetchVideos() {
  if (!state.client) return;

  els.loadingState.classList.remove("hidden");
  els.emptyState.classList.add("hidden");
  els.videosGrid.innerHTML = "";
  hideFeedback(els.dashboardFeedback);

  const [videosRes, categoriesRes] = await Promise.all([
    state.client
      .from("videos")
      .select("*")
      .order("created_at", { ascending: false }),
    state.client
      .from("categories")
      .select("*")
      .order("name", { ascending: true }),
  ]);

  els.loadingState.classList.add("hidden");

  if (videosRes.error) {
    showFeedback(els.dashboardFeedback, `Erro ao carregar vídeos: ${videosRes.error.message}`);
    return;
  }

  state.videos = videosRes.data || [];
  state.categories = categoriesRes.error ? [] : (categoriesRes.data || []);
  renderDashboard();
}

function getAllCategoryNames() {
  const map = new Map();
  state.categories.forEach((c) => {
    const name = (c.name || "").trim();
    if (name) map.set(name.toLowerCase(), name);
  });
  state.videos.forEach((v) => {
    const name = (v.tag || "").trim();
    if (name && !map.has(name.toLowerCase())) {
      map.set(name.toLowerCase(), name);
    }
  });
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

async function ensureCategoryExists(rawName) {
  const name = rawName.trim();
  if (!name || !state.client) return null;

  const existing = state.categories.find(
    (c) => (c.name || "").trim().toLowerCase() === name.toLowerCase()
  );
  if (existing) return existing;

  const { data, error } = await state.client
    .from("categories")
    .insert({ name })
    .select()
    .single();

  if (error) {
    // Se já existir por race condition ou tabela não criada ainda, apenas ignora
    return null;
  }

  if (data) {
    state.categories.push(data);
    state.categories.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }
  return data;
}

async function handleDeleteCategory(categoryObj) {
  if (!state.client || !categoryObj?.id) return;

  const { error } = await state.client
    .from("categories")
    .delete()
    .eq("id", categoryObj.id);

  if (error) {
    showFeedback(els.dashboardFeedback, `Erro ao excluir categoria: ${error.message}`);
    return;
  }

  state.categories = state.categories.filter((c) => c.id !== categoryObj.id);
  if (state.tagFilter.toLowerCase() === categoryObj.name.toLowerCase()) {
    state.tagFilter = "ALL";
  }
  renderDashboard();
}

// --- Rendering ---
function renderCounts() {
  const pending = state.videos.filter((v) => !v.watched).length;
  const watched = state.videos.filter((v) => v.watched).length;
  els.countPending.textContent = pending;
  els.countWatched.textContent = watched;
  els.countAll.textContent = state.videos.length;
}

function renderTagFilters() {
  const tags = getAllCategoryNames();

  if (
    state.tagFilter !== "ALL" &&
    !tags.some((t) => t.toLowerCase() === state.tagFilter.toLowerCase())
  ) {
    state.tagFilter = "ALL";
  }

  els.tagFilters.classList.remove("hidden");
  els.tagFilters.innerHTML = "";

  const makeSimplePill = (label, value) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tag-pill${state.tagFilter === value ? " active" : ""}`;
    btn.textContent = label;
    btn.addEventListener("click", () => {
      state.tagFilter = value;
      renderDashboard();
    });
    return btn;
  };

  els.tagFilters.appendChild(makeSimplePill("Todas", "ALL"));

  tags.forEach((tag) => {
    const savedCategory = state.categories.find(
      (c) => (c.name || "").trim().toLowerCase() === tag.toLowerCase()
    );
    const isActive = state.tagFilter.toLowerCase() === tag.toLowerCase();

    if (!savedCategory) {
      els.tagFilters.appendChild(makeSimplePill(tag, tag));
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = `tag-pill-wrap${isActive ? " active" : ""}`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tag-pill";
    btn.textContent = tag;
    btn.addEventListener("click", () => {
      state.tagFilter = tag;
      renderDashboard();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "tag-delete-btn";
    delBtn.title = `Remover categoria "${tag}"`;
    delBtn.setAttribute("aria-label", `Remover categoria ${tag}`);
    delBtn.textContent = "×";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      handleDeleteCategory(savedCategory);
    });

    wrap.append(btn, delBtn);
    els.tagFilters.appendChild(wrap);
  });

  if (state.isCreatingCategory) {
    const form = document.createElement("form");
    form.className = "category-inline-form";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "category-inline-input";
    input.placeholder = "Nome da categoria...";
    input.maxLength = 40;
    input.required = true;

    const btnSave = document.createElement("button");
    btnSave.type = "submit";
    btnSave.className = "tag-pill active";
    btnSave.textContent = "Criar";

    const btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.className = "tag-pill";
    btnCancel.textContent = "Cancelar";
    btnCancel.addEventListener("click", () => {
      state.isCreatingCategory = false;
      renderTagFilters();
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      btnSave.disabled = true;
      btnSave.textContent = "...";
      await ensureCategoryExists(name);
      state.isCreatingCategory = false;
      state.tagFilter = name;
      renderDashboard();
    });

    form.append(input, btnSave, btnCancel);
    els.tagFilters.appendChild(form);
    setTimeout(() => input.focus(), 0);
  } else {
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "tag-pill tag-pill-add";
    addBtn.textContent = "+ Nova categoria";
    addBtn.addEventListener("click", () => {
      state.isCreatingCategory = true;
      renderTagFilters();
    });
    els.tagFilters.appendChild(addBtn);
  }
}

function getFilteredVideos() {
  const query = state.searchQuery.trim().toLowerCase();

  return state.videos.filter((video) => {
    if (state.statusFilter === "pending" && video.watched) return false;
    if (state.statusFilter === "watched" && !video.watched) return false;

    if (state.tagFilter !== "ALL") {
      const videoTag = (video.tag || "").trim();
      if (videoTag !== state.tagFilter) return false;
    }

    if (query) {
      const inTitle = (video.title || "").toLowerCase().includes(query);
      const inNote = (video.note || "").toLowerCase().includes(query);
      const inTag = (video.tag || "").toLowerCase().includes(query);
      if (!inTitle && !inNote && !inTag) return false;
    }

    return true;
  });
}

function createVideoCard(video) {
  const ytId = extractYouTubeId(video.url);

  const card = document.createElement("article");
  card.className = `video-card${video.watched ? " is-watched" : ""}`;

  // Thumbnail
  const thumbWrap = document.createElement("div");
  thumbWrap.className = "thumb-wrap";
  thumbWrap.title = ytId ? "Assistir no player" : "Abrir link em nova aba";
  thumbWrap.addEventListener("click", () => handleWatchVideo(video));

  if (ytId) {
    const img = document.createElement("img");
    img.className = "thumb-img";
    img.src = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    img.alt = video.title;
    img.loading = "lazy";
    thumbWrap.appendChild(img);
  } else {
    const fallback = document.createElement("div");
    fallback.className = "thumb-fallback";

    const icon = document.createElement("span");
    icon.className = "thumb-fallback-icon";
    icon.textContent = "🎬";

    const host = document.createElement("span");
    host.className = "thumb-fallback-host";
    host.textContent = getHostname(video.url);

    fallback.append(icon, host);
    thumbWrap.appendChild(fallback);
  }

  const overlay = document.createElement("div");
  overlay.className = "thumb-play-overlay";
  const badge = document.createElement("span");
  badge.className = "thumb-play-badge";
  badge.textContent = ytId ? "▶" : "↗";
  overlay.appendChild(badge);
  thumbWrap.appendChild(overlay);

  // Body
  const body = document.createElement("div");
  body.className = "card-body";

  const meta = document.createElement("div");
  meta.className = "card-meta";

  if (video.tag) {
    const tagEl = document.createElement("span");
    tagEl.className = "card-tag";
    tagEl.textContent = video.tag;
    meta.appendChild(tagEl);
  } else {
    meta.appendChild(document.createElement("span"));
  }

  const dateEl = document.createElement("span");
  dateEl.textContent = formatDate(video.created_at);
  meta.appendChild(dateEl);

  const titleEl = document.createElement("h3");
  titleEl.className = "card-title";
  titleEl.textContent = video.title;

  body.append(meta, titleEl);

  if (video.note) {
    const noteEl = document.createElement("p");
    noteEl.className = "card-note";
    noteEl.textContent = video.note;
    body.appendChild(noteEl);
  }

  // Actions
  const actions = document.createElement("div");
  actions.className = "card-actions";

  const btnWatch = document.createElement("button");
  btnWatch.type = "button";
  btnWatch.className = "btn btn-primary btn-sm btn-watch";
  btnWatch.textContent = ytId ? "▶ Assistir" : "↗ Abrir";
  btnWatch.addEventListener("click", () => handleWatchVideo(video));

  const btnToggle = document.createElement("button");
  btnToggle.type = "button";
  btnToggle.className = "btn btn-secondary btn-sm";
  btnToggle.textContent = video.watched ? "↩ Pendente" : "✓ Assistido";
  btnToggle.addEventListener("click", () => handleToggleWatched(video, btnToggle));

  const btnDelete = document.createElement("button");
  btnDelete.type = "button";
  btnDelete.className = "btn btn-danger btn-sm";
  btnDelete.textContent = "Excluir";
  btnDelete.addEventListener("click", () => handleDeleteVideo(video, btnDelete));

  actions.append(btnWatch, btnToggle, btnDelete);
  body.appendChild(actions);

  card.append(thumbWrap, body);
  return card;
}

function renderDashboard() {
  renderCounts();
  renderTagFilters();

  const filtered = getFilteredVideos();
  els.videosGrid.innerHTML = "";

  if (filtered.length === 0) {
    els.emptyState.classList.remove("hidden");
    els.emptyMessage.textContent =
      state.videos.length === 0
        ? "Sua caixa está vazia! Salve vídeos pela extensão ou clique em + Adicionar."
        : "Nenhum vídeo corresponde aos filtros atuais.";
    return;
  }

  els.emptyState.classList.add("hidden");
  const fragment = document.createDocumentFragment();
  filtered.forEach((video) => {
    fragment.appendChild(createVideoCard(video));
  });
  els.videosGrid.appendChild(fragment);
}

// --- Actions ---
function handleWatchVideo(video) {
  const ytId = extractYouTubeId(video.url);
  if (!ytId) {
    window.open(video.url, "_blank", "noopener,noreferrer");
    return;
  }

  state.activePlayerVideoId = video.id;
  els.playerTitle.textContent = video.title;
  els.playerIframe.src = `https://www.youtube.com/embed/${ytId}?autoplay=1`;
  els.playerExternalLink.href = video.url;
  els.playerToggleWatched.textContent = video.watched
    ? "Voltar para pendente"
    : "Marcar como assistido";

  els.modalPlayer.classList.remove("hidden");
}

function closePlayerModal() {
  els.modalPlayer.classList.add("hidden");
  els.playerIframe.src = "";
  state.activePlayerVideoId = null;
}

async function handleToggleWatched(video, buttonEl) {
  const nextWatched = !video.watched;
  if (buttonEl) buttonEl.disabled = true;

  const { data, error } = await state.client
    .from("videos")
    .update({
      watched: nextWatched,
      watched_at: nextWatched ? new Date().toISOString() : null,
    })
    .eq("id", video.id)
    .select()
    .single();

  if (buttonEl) buttonEl.disabled = false;

  if (error) {
    showFeedback(els.dashboardFeedback, `Erro ao atualizar vídeo: ${error.message}`);
    return;
  }

  state.videos = state.videos.map((v) => (v.id === video.id ? data : v));
  renderDashboard();

  if (state.activePlayerVideoId === video.id) {
    els.playerToggleWatched.textContent = data.watched
      ? "Voltar para pendente"
      : "Marcar como assistido";
  }
}

async function handleDeleteVideo(video, buttonEl) {
  if (!window.confirm(`Excluir "${video.title}" da sua lista?`)) {
    return;
  }

  if (buttonEl) buttonEl.disabled = true;

  const { error } = await state.client
    .from("videos")
    .delete()
    .eq("id", video.id);

  if (error) {
    if (buttonEl) buttonEl.disabled = false;
    showFeedback(els.dashboardFeedback, `Erro ao excluir vídeo: ${error.message}`);
    return;
  }

  state.videos = state.videos.filter((v) => v.id !== video.id);
  renderDashboard();
}

// --- Add Modal ---
function getAddChipButtons() {
  return Array.from(els.addChipsContainer.querySelectorAll(".chip"));
}

function syncAddChipHighlight() {
  const current = els.addTag.value.trim().toLowerCase();
  getAddChipButtons().forEach((chip) => {
    chip.classList.toggle(
      "active",
      current !== "" && chip.dataset.tag.toLowerCase() === current
    );
  });
}

function renderAddChips() {
  const categoryNames = getAllCategoryNames();
  const list = categoryNames.length > 0 ? categoryNames : ["Tech", "Estudo", "Lazer", "Rapido"];
  els.addChipsContainer.innerHTML = "";

  list.forEach((name) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.dataset.tag = name;
    btn.textContent = name;
    btn.addEventListener("click", () => {
      if (els.addTag.value.trim().toLowerCase() === name.toLowerCase()) {
        els.addTag.value = "";
      } else {
        els.addTag.value = name;
      }
      syncAddChipHighlight();
    });
    els.addChipsContainer.appendChild(btn);
  });
}

function openAddModal() {
  els.formAdd.reset();
  renderAddChips();
  syncAddChipHighlight();
  hideFeedback(els.addFeedback);
  els.modalAdd.classList.remove("hidden");
  els.addUrl.focus();
}

function closeAddModal() {
  els.modalAdd.classList.add("hidden");
}

// --- Event Listeners ---
els.btnOpenConfig.addEventListener("click", () => {
  if (state.config) {
    els.cfgUrl.value = state.config.url;
    els.cfgKey.value = state.config.anonKey;
    els.btnConfigCancel.classList.remove("hidden");
  } else {
    els.btnConfigCancel.classList.add("hidden");
  }
  showView("config");
});

els.btnConfigCancel.addEventListener("click", () => {
  if (state.session) {
    showView("dashboard");
  } else {
    showView("login");
  }
});

els.formConfig.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideFeedback(els.configFeedback);

  let url;
  try {
    url = normalizeUrl(els.cfgUrl.value);
  } catch {
    showFeedback(els.configFeedback, "URL inválida. Use o formato https://seuprojeto.supabase.co");
    return;
  }

  const anonKey = els.cfgKey.value.trim();

  if (!url.startsWith("https://")) {
    showFeedback(els.configFeedback, "A Project URL deve começar com https://");
    return;
  }

  if (url === "https://supabase.com") {
    showFeedback(
      els.configFeedback,
      "Essa é a URL do painel. Copie a Project URL em Project Settings > Data API."
    );
    return;
  }

  if (!anonKey) {
    showFeedback(els.configFeedback, "Informe a Anon Public Key.");
    return;
  }

  state.config = { url, anonKey };
  saveConfig(state.config);
  initSupabaseClient(state.config);

  const { data } = await state.client.auth.getSession();
  state.session = data?.session || null;

  if (state.session) {
    showView("dashboard");
    fetchVideos();
  } else {
    showView("login");
  }
});

els.formLogin.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideFeedback(els.loginFeedback);

  const email = els.loginEmail.value.trim();
  const password = els.loginPassword.value;

  els.btnLogin.disabled = true;
  els.btnLogin.textContent = "Entrando...";

  const { data, error } = await state.client.auth.signInWithPassword({
    email,
    password,
  });

  els.btnLogin.disabled = false;
  els.btnLogin.textContent = "Entrar";

  if (error) {
    showFeedback(els.loginFeedback, error.message || "Falha ao entrar.");
    return;
  }

  state.session = data.session;
  els.loginPassword.value = "";
  showView("dashboard");
  fetchVideos();
});

els.btnLogout.addEventListener("click", async () => {
  if (state.client) {
    await state.client.auth.signOut();
  }
  state.session = null;
  state.videos = [];
  showView("login");
});

els.tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    els.tabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.statusFilter = tab.dataset.status;
    renderDashboard();
  });
});

els.searchInput.addEventListener("input", () => {
  state.searchQuery = els.searchInput.value;
  renderDashboard();
});

els.btnOpenAdd.addEventListener("click", openAddModal);

els.addTag.addEventListener("input", syncAddChipHighlight);

els.formAdd.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideFeedback(els.addFeedback);

  const url = els.addUrl.value.trim();
  const title = els.addTitle.value.trim();
  const tag = els.addTag.value.trim();
  const note = els.addNote.value.trim();

  if (!url || !title) {
    showFeedback(els.addFeedback, "URL e Título são obrigatórios.");
    return;
  }

  els.btnAddSubmit.disabled = true;
  els.btnAddSubmit.textContent = "Salvando...";

  const { data, error } = await state.client
    .from("videos")
    .insert({
      url,
      title,
      tag: tag || null,
      note: note || null,
    })
    .select()
    .single();

  els.btnAddSubmit.disabled = false;
  els.btnAddSubmit.textContent = "Salvar Vídeo";

  if (error) {
    showFeedback(els.addFeedback, `Erro ao salvar: ${error.message}`);
    return;
  }

  if (tag) {
    await ensureCategoryExists(tag);
  }

  state.videos.unshift(data);
  closeAddModal();
  renderDashboard();
});

els.playerToggleWatched.addEventListener("click", () => {
  const video = state.videos.find((v) => v.id === state.activePlayerVideoId);
  if (video) {
    handleToggleWatched(video, els.playerToggleWatched);
  }
});

document.addEventListener("click", (e) => {
  const closeTarget = e.target.closest("[data-close]");
  if (!closeTarget) return;
  const which = closeTarget.getAttribute("data-close");
  if (which === "player") closePlayerModal();
  if (which === "add") closeAddModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!els.modalPlayer.classList.contains("hidden")) closePlayerModal();
  if (!els.modalAdd.classList.contains("hidden")) closeAddModal();
});

// --- Init ---
async function init() {
  state.config = loadConfig();

  if (!state.config?.url || !state.config?.anonKey) {
    els.btnConfigCancel.classList.add("hidden");
    showView("config");
    return;
  }

  try {
    initSupabaseClient(state.config);
  } catch (err) {
    showView("config");
    showFeedback(els.configFeedback, err.message);
    return;
  }

  const { data } = await state.client.auth.getSession();
  state.session = data?.session || null;

  state.client.auth.onAuthStateChange((_event, session) => {
    state.session = session;
  });

  if (!state.session) {
    showView("login");
    return;
  }

  showView("dashboard");
  fetchVideos();
}

init();
