const STORAGE_KEYS = {
  CONFIG: "supabaseConfig",
  SESSION: "supabaseSession",
  CLOSE_TAB: "closeTabPref",
};

const els = {
  userBadge: document.getElementById("user-badge"),
  btnSettings: document.getElementById("btn-settings"),
  btnLogout: document.getElementById("btn-logout"),

  viewConfig: document.getElementById("view-config"),
  viewLogin: document.getElementById("view-login"),
  viewCapture: document.getElementById("view-capture"),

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

  formCapture: document.getElementById("form-capture"),
  videoTitle: document.getElementById("video-title"),
  videoUrl: document.getElementById("video-url"),
  videoTag: document.getElementById("video-tag"),
  videoNote: document.getElementById("video-note"),
  closeTab: document.getElementById("close-tab"),
  btnSave: document.getElementById("btn-save"),
  captureFeedback: document.getElementById("capture-feedback"),
  chipsContainer: document.getElementById("popup-chips"),
};

let currentConfig = null;
let currentSession = null;
let activeTabId = null;

// --- Storage helpers ---
function storageGet(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, (result) => resolve(result));
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    chrome.storage.local.set(obj, () => resolve());
  });
}

function storageRemove(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.remove(keys, () => resolve());
  });
}

// --- UI helpers ---
function showFeedback(el, message, type = "error") {
  el.textContent = message;
  el.className = `feedback ${type}`;
  el.classList.remove("hidden");
}

function hideFeedback(el) {
  el.textContent = "";
  el.className = "feedback hidden";
}

function updateHeaderState() {
  const email = currentSession?.user?.email;
  if (email) {
    els.userBadge.textContent = email;
    els.userBadge.classList.remove("hidden");
    els.btnLogout.classList.remove("hidden");
  } else {
    els.userBadge.textContent = "";
    els.userBadge.classList.add("hidden");
    els.btnLogout.classList.add("hidden");
  }
}

function showView(viewName) {
  els.viewConfig.classList.add("hidden");
  els.viewLogin.classList.add("hidden");
  els.viewCapture.classList.add("hidden");

  hideFeedback(els.configFeedback);
  hideFeedback(els.loginFeedback);
  hideFeedback(els.captureFeedback);

  if (viewName === "config") {
    els.viewConfig.classList.remove("hidden");
  } else if (viewName === "login") {
    els.viewLogin.classList.remove("hidden");
  } else if (viewName === "capture") {
    els.viewCapture.classList.remove("hidden");
  }

  updateHeaderState();
}

function normalizeUrl(rawUrl) {
  const parsed = new URL(rawUrl.trim());
  return parsed.origin;
}

function getChipButtons() {
  return Array.from(els.chipsContainer.querySelectorAll(".chip"));
}

function syncChipHighlight() {
  const currentTag = els.videoTag.value.trim().toLowerCase();
  getChipButtons().forEach((chip) => {
    const isMatch = chip.dataset.tag.toLowerCase() === currentTag && currentTag !== "";
    chip.classList.toggle("active", isMatch);
  });
}

function renderPopupChips(categoryNames) {
  const list = categoryNames.length > 0 ? categoryNames : ["Tech", "Estudo", "Lazer", "Rapido"];
  els.chipsContainer.innerHTML = "";

  list.forEach((name) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.dataset.tag = name;
    btn.textContent = name;
    btn.addEventListener("click", () => {
      if (els.videoTag.value.trim().toLowerCase() === name.toLowerCase()) {
        els.videoTag.value = "";
      } else {
        els.videoTag.value = name;
      }
      syncChipHighlight();
    });
    els.chipsContainer.appendChild(btn);
  });

  syncChipHighlight();
}

async function loadCategories() {
  const namesMap = new Map();

  try {
    const catRes = await authenticatedFetch("/rest/v1/categories?select=id,name&order=name.asc");
    if (catRes.ok) {
      const rows = await catRes.json();
      (rows || []).forEach((row) => {
        const name = (row.name || "").trim();
        if (name) namesMap.set(name.toLowerCase(), name);
      });
    }

    const vidRes = await authenticatedFetch("/rest/v1/videos?select=tag&tag=not.is.null");
    if (vidRes.ok) {
      const rows = await vidRes.json();
      (rows || []).forEach((row) => {
        const name = (row.tag || "").trim();
        if (name && !namesMap.has(name.toLowerCase())) {
          namesMap.set(name.toLowerCase(), name);
        }
      });
    }
  } catch {
    // Fallback silencioso para chips padrão se offline/não autenticado
  }

  const sorted = Array.from(namesMap.values()).sort((a, b) => a.localeCompare(b, "pt-BR"));
  renderPopupChips(sorted);
}

// --- Supabase Auth & REST ---
function buildSessionObject(data) {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = data.expires_at ?? nowSec + Number(data.expires_in || 3600);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: expiresAt,
    user: data.user || currentSession?.user || null,
  };
}

function isTokenExpiringSoon(session) {
  if (!session?.expires_at) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  return nowSec >= session.expires_at - 60;
}

async function parseErrorMessage(response) {
  try {
    const body = await response.json();
    return body.error_description || body.msg || body.message || body.error || `Erro HTTP ${response.status}`;
  } catch {
    return `Erro HTTP ${response.status}`;
  }
}

async function signInWithPassword(email, password) {
  const res = await fetch(`${currentConfig.url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: currentConfig.anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const data = await res.json();
  currentSession = buildSessionObject(data);
  await storageSet({ [STORAGE_KEYS.SESSION]: currentSession });
  return currentSession;
}

async function refreshSession() {
  if (!currentConfig || !currentSession?.refresh_token) {
    throw new Error("Sessão ausente.");
  }

  const res = await fetch(`${currentConfig.url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: {
      apikey: currentConfig.anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refresh_token: currentSession.refresh_token }),
  });

  if (!res.ok) {
    currentSession = null;
    await storageRemove(STORAGE_KEYS.SESSION);
    throw new Error("Sessão expirada. Faça login novamente.");
  }

  const data = await res.json();
  currentSession = buildSessionObject(data);
  await storageSet({ [STORAGE_KEYS.SESSION]: currentSession });
  return currentSession;
}

async function authenticatedFetch(path, options = {}) {
  if (!currentConfig) {
    throw new Error("Configure o Supabase antes de continuar.");
  }

  if (!currentSession?.access_token) {
    throw new Error("Sessão expirada. Faça login novamente.");
  }

  if (isTokenExpiringSoon(currentSession)) {
    await refreshSession();
  }

  const buildHeaders = () => ({
    apikey: currentConfig.anonKey,
    Authorization: `Bearer ${currentSession.access_token}`,
    "Content-Type": "application/json",
    ...(options.headers || {}),
  });

  let res = await fetch(`${currentConfig.url}${path}`, {
    ...options,
    headers: buildHeaders(),
  });

  if (res.status === 401) {
    await refreshSession();
    res = await fetch(`${currentConfig.url}${path}`, {
      ...options,
      headers: buildHeaders(),
    });
  }

  return res;
}

// --- Active tab loader ---
function loadActiveTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs?.[0];
      if (tab) {
        activeTabId = tab.id ?? null;
        els.videoTitle.value = tab.title || "";
        els.videoUrl.value = tab.url || "";
      }
      resolve();
    });
  });
}

// --- Event handlers ---
els.btnSettings.addEventListener("click", () => {
  if (currentConfig) {
    els.cfgUrl.value = currentConfig.url;
    els.cfgKey.value = currentConfig.anonKey;
    els.btnConfigCancel.classList.remove("hidden");
  } else {
    els.btnConfigCancel.classList.add("hidden");
  }
  showView("config");
});

els.btnConfigCancel.addEventListener("click", async () => {
  if (currentSession?.access_token) {
    await loadActiveTab();
    loadCategories();
    showView("capture");
  } else {
    showView("login");
  }
});

els.btnLogout.addEventListener("click", async () => {
  try {
    if (currentConfig && currentSession?.access_token) {
      await fetch(`${currentConfig.url}/auth/v1/logout`, {
        method: "POST",
        headers: {
          apikey: currentConfig.anonKey,
          Authorization: `Bearer ${currentSession.access_token}`,
        },
      });
    }
  } catch {
    // Ignora falha de rede ao encerrar sessao localmente
  }

  currentSession = null;
  await storageRemove(STORAGE_KEYS.SESSION);
  els.loginPassword.value = "";
  showView("login");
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

  if (url.includes("supabase.com/dashboard") || url === "https://supabase.com") {
    showFeedback(
      els.configFeedback,
      "Essa é a URL do painel. Copie a Project URL em Project Settings > Data API (ex: https://seuprojeto.supabase.co)."
    );
    return;
  }

  if (!anonKey) {
    showFeedback(els.configFeedback, "Informe a Anon Public Key.");
    return;
  }

  currentConfig = { url, anonKey };
  await storageSet({ [STORAGE_KEYS.CONFIG]: currentConfig });

  if (currentSession?.access_token) {
    await loadActiveTab();
    loadCategories();
    showView("capture");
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

  try {
    await signInWithPassword(email, password);
    els.loginPassword.value = "";
    await loadActiveTab();
    loadCategories();
    showView("capture");
  } catch (err) {
    showFeedback(els.loginFeedback, err.message || "Falha ao autenticar.");
  } finally {
    els.btnLogin.disabled = false;
    els.btnLogin.textContent = "Entrar";
  }
});

els.videoTag.addEventListener("input", syncChipHighlight);

els.closeTab.addEventListener("change", () => {
  storageSet({ [STORAGE_KEYS.CLOSE_TAB]: els.closeTab.checked });
});

els.formCapture.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideFeedback(els.captureFeedback);

  const title = els.videoTitle.value.trim();
  const url = els.videoUrl.value.trim();
  const tag = els.videoTag.value.trim();
  const note = els.videoNote.value.trim();

  if (!title || !url) {
    showFeedback(els.captureFeedback, "Título e URL são obrigatórios.");
    return;
  }

  els.btnSave.disabled = true;
  els.btnSave.textContent = "Salvando...";

  try {
    const res = await authenticatedFetch("/rest/v1/videos", {
      method: "POST",
      headers: {
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        title,
        url,
        tag: tag || null,
        note: note || null,
      }),
    });

    if (!res.ok) {
      throw new Error(await parseErrorMessage(res));
    }

    if (tag) {
      authenticatedFetch("/rest/v1/categories", {
        method: "POST",
        body: JSON.stringify({ name: tag }),
      }).catch(() => {});
      loadCategories();
    }

    if (els.closeTab.checked && activeTabId !== null) {
      chrome.tabs.remove(activeTabId, () => {
        window.close();
      });
      return;
    }

    showFeedback(els.captureFeedback, "Vídeo salvo no LaterBox!", "success");
    els.videoNote.value = "";
  } catch (err) {
    if (err.message.toLowerCase().includes("sessão expirada") || err.message.toLowerCase().includes("sessão ausente")) {
      showView("login");
      showFeedback(els.loginFeedback, err.message, "error");
    } else {
      showFeedback(els.captureFeedback, err.message || "Erro ao salvar vídeo.", "error");
    }
  } finally {
    els.btnSave.disabled = false;
    els.btnSave.textContent = "Salvar Vídeo";
  }
});

// --- Init ---
async function init() {
  const stored = await storageGet([
    STORAGE_KEYS.CONFIG,
    STORAGE_KEYS.SESSION,
    STORAGE_KEYS.CLOSE_TAB,
  ]);

  currentConfig = stored[STORAGE_KEYS.CONFIG] || null;
  currentSession = stored[STORAGE_KEYS.SESSION] || null;
  els.closeTab.checked = Boolean(stored[STORAGE_KEYS.CLOSE_TAB]);

  if (!currentConfig?.url || !currentConfig?.anonKey) {
    els.btnConfigCancel.classList.add("hidden");
    showView("config");
    return;
  }

  if (!currentSession?.access_token) {
    showView("login");
    return;
  }

  await loadActiveTab();
  loadCategories();
  showView("capture");
}

init();
