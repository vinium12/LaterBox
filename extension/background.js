const STORAGE_KEYS = {
  CONFIG: "supabaseConfig",
  SESSION: "supabaseSession",
};

const CONTEXT_MENU_ID = "laterbox-save-link";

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

// --- Supabase Auth & REST ---
function buildSessionObject(data, previousSession = null) {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = data.expires_at ?? nowSec + Number(data.expires_in || 3600);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: expiresAt,
    user: data.user || previousSession?.user || null,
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
    return (
      body.error_description ||
      body.msg ||
      body.message ||
      body.error ||
      `Erro HTTP ${response.status}`
    );
  } catch {
    return `Erro HTTP ${response.status}`;
  }
}

async function refreshSession(config, session) {
  if (!config?.url || !config?.anonKey || !session?.refresh_token) {
    throw new Error("AUTH_REQUIRED");
  }

  const res = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: {
      apikey: config.anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });

  if (!res.ok) {
    await storageRemove(STORAGE_KEYS.SESSION);
    throw new Error("AUTH_REQUIRED");
  }

  const data = await res.json();
  const updatedSession = buildSessionObject(data, session);
  await storageSet({ [STORAGE_KEYS.SESSION]: updatedSession });
  return updatedSession;
}

async function saveVideoToSupabase({ title, url, tag = null, note = null }) {
  const stored = await storageGet([STORAGE_KEYS.CONFIG, STORAGE_KEYS.SESSION]);
  const config = stored[STORAGE_KEYS.CONFIG];
  let session = stored[STORAGE_KEYS.SESSION];

  if (!config?.url || !config?.anonKey) {
    const err = new Error("Configure o Supabase na extensão LaterBox primeiro.");
    err.code = "CONFIG_REQUIRED";
    throw err;
  }

  if (!session?.access_token) {
    const err = new Error("Faça login na extensão LaterBox para salvar vídeos.");
    err.code = "AUTH_REQUIRED";
    throw err;
  }

  if (isTokenExpiringSoon(session)) {
    try {
      session = await refreshSession(config, session);
    } catch {
      const err = new Error("Sessão expirada. Faça login novamente na extensão.");
      err.code = "AUTH_REQUIRED";
      throw err;
    }
  }

  const doInsert = (accessToken) =>
    fetch(`${config.url}/rest/v1/videos`, {
      method: "POST",
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        title,
        url,
        tag: tag || null,
        note: note || null,
      }),
    });

  let res = await doInsert(session.access_token);

  if (res.status === 401) {
    try {
      session = await refreshSession(config, session);
      res = await doInsert(session.access_token);
    } catch {
      const err = new Error("Sessão expirada. Faça login novamente na extensão.");
      err.code = "AUTH_REQUIRED";
      throw err;
    }
  }

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  return res.json();
}

// --- Helpers para URL/Titulo ---
function cleanYouTubeUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      if (id) return `https://www.youtube.com/watch?v=${id}`;
    }

    if (host === "youtube.com" || host === "m.youtube.com") {
      if (parsed.pathname === "/watch") {
        const v = parsed.searchParams.get("v");
        if (v) return `https://www.youtube.com/watch?v=${v}`;
      }
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (parts[0] === "shorts" && parts[1]) {
        return `https://www.youtube.com/shorts/${parts[1]}`;
      }
      if (parts[0] === "live" && parts[1]) {
        return `https://www.youtube.com/watch?v=${parts[1]}`;
      }
    }
  } catch {
    return rawUrl;
  }
  return rawUrl;
}

async function fetchYouTubeTitle(videoUrl) {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`;
    const res = await fetch(oembedUrl);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.title || null;
  } catch {
    return null;
  }
}

// --- Mensagens do Content Script ---
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "SAVE_VIDEO") return false;

  (async () => {
    try {
      const rawUrl = (message.payload?.url || "").trim();
      let title = (message.payload?.title || "").trim();
      const url = cleanYouTubeUrl(rawUrl);

      if (!url) {
        sendResponse({ ok: false, error: "URL do vídeo não encontrada." });
        return;
      }

      if (!title) {
        title = (await fetchYouTubeTitle(url)) || "Vídeo do YouTube";
      }

      await saveVideoToSupabase({
        title,
        url,
        tag: message.payload?.tag || null,
        note: message.payload?.note || null,
      });

      sendResponse({ ok: true, url, title });
    } catch (err) {
      sendResponse({
        ok: false,
        error: err.message || "Erro ao salvar vídeo.",
        code: err.code || "UNKNOWN",
      });
    }
  })();

  return true; // Mantém o canal aberto para resposta assíncrona
});

// --- Menu de Contexto (Botão Direito em links) ---
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: "Salvar vídeo no LaterBox",
      contexts: ["link"],
      targetUrlPatterns: [
        "https://www.youtube.com/watch*",
        "https://www.youtube.com/shorts/*",
        "https://m.youtube.com/watch*",
        "https://m.youtube.com/shorts/*",
        "https://youtu.be/*",
      ],
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !info.linkUrl) return;

  const url = cleanYouTubeUrl(info.linkUrl);
  let title = (info.selectionText || "").trim();

  if (!title) {
    title = (await fetchYouTubeTitle(url)) || "Vídeo do YouTube";
  }

  try {
    await saveVideoToSupabase({ title, url });
    if (tab?.id) {
      chrome.tabs.sendMessage(
        tab.id,
        { type: "LATERBOX_TOAST", payload: { message: "Vídeo salvo no LaterBox!", type: "success", url } },
        () => void chrome.runtime.lastError
      );
    }
  } catch (err) {
    if (tab?.id) {
      chrome.tabs.sendMessage(
        tab.id,
        {
          type: "LATERBOX_TOAST",
          payload: { message: err.message || "Erro ao salvar vídeo.", type: "error" },
        },
        () => void chrome.runtime.lastError
      );
    }
  }
});
