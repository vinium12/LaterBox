(() => {
  const CARD_SELECTOR = [
    "ytd-rich-item-renderer",
    "ytd-video-renderer",
    "ytd-compact-video-renderer",
    "ytd-grid-video-renderer",
    "ytd-playlist-video-renderer",
    "yt-lockup-view-model",
    "ytm-shorts-lockup-view-model",
    "ytm-shorts-lockup-view-model-v2",
  ].join(", ");

  const savedUrlsInSession = new Set();
  let scanScheduled = false;
  let toastTimeout = null;
  let activePopover = null;

  const ICON_BOOKMARK = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
    </svg>
  `;

  const ICON_CHECK = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
  `;

  function showToast(message, type = "success") {
    let toast = document.getElementById("laterbox-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "laterbox-toast";
      toast.className = "laterbox-toast";
      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.className = `laterbox-toast is-${type}`;
    // Force reflow para reiniciar animacao se ja estiver visivel
    void toast.offsetWidth;
    toast.classList.add("is-visible");

    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 3200);
  }

  function cleanYouTubeUrl(href) {
    try {
      const parsed = new URL(href, window.location.origin);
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
      return parsed.href;
    } catch {
      return href;
    }
  }

  function extractCardData(card) {
    const linkEl = card.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]');
    if (!linkEl) return null;

    const rawHref = linkEl.getAttribute("href");
    if (!rawHref) return null;
    const url = cleanYouTubeUrl(rawHref);

    const titleCandidates = [
      card.querySelector("#video-title"),
      card.querySelector("a#video-title-link"),
      card.querySelector(".yt-lockup-metadata-view-model__title"),
      card.querySelector(".yt-lockup-metadata-view-model-wiz__title"),
      card.querySelector("h3 a"),
      card.querySelector("h3 span"),
      card.querySelector("h3"),
      card.querySelector('a[title][href*="/watch?v="], a[title][href*="/shorts/"]'),
      linkEl,
    ];

    let title = "";
    for (const el of titleCandidates) {
      if (!el) continue;
      const candidate =
        el.getAttribute?.("title") ||
        el.textContent ||
        el.getAttribute?.("aria-label") ||
        "";
      const normalized = candidate.replace(/\s+/g, " ").trim();
      if (normalized) {
        title = normalized;
        break;
      }
    }

    return { url, title };
  }

  function findButtonHost(card) {
    const candidates = [
      card.querySelector(".yt-lockup-metadata-view-model__text-container"),
      card.querySelector(".yt-lockup-metadata-view-model-wiz__text-container"),
      card.querySelector("yt-lockup-metadata-view-model"),
      card.querySelector("#details #meta"),
      card.querySelector("#meta"),
      card.querySelector("#details"),
      card.querySelector(".shortsLockupViewModelHostOutsideMetadata"),
      card.querySelector(".shortsLockupViewModelHostMetadata"),
    ];

    for (const el of candidates) {
      if (el) return el;
    }

    return card;
  }

  function setButtonState(btn, state, savedLabel = "Salvo") {
    btn.classList.remove("is-saving", "is-saved");
    if (state === "saving") {
      btn.classList.add("is-saving");
      btn.disabled = true;
      btn.innerHTML = `${ICON_BOOKMARK}<span>Salvando...</span>`;
      btn.title = "Salvando no LaterBox...";
    } else if (state === "saved") {
      btn.classList.add("is-saved");
      btn.disabled = false;
      const span = document.createElement("span");
      span.textContent = savedLabel;
      btn.innerHTML = ICON_CHECK;
      btn.appendChild(span);
      btn.title = "Salvo no LaterBox";
    } else {
      btn.disabled = false;
      btn.innerHTML = `${ICON_BOOKMARK}<span>LaterBox</span>`;
      btn.title = "Salvar vídeo no LaterBox";
    }
  }

  function closePopover() {
    if (activePopover) {
      activePopover.remove();
      activePopover = null;
    }
  }

  function saveVideoWithCategory(btn, videoData, tag) {
    closePopover();
    setButtonState(btn, "saving");

    chrome.runtime.sendMessage(
      {
        type: "SAVE_VIDEO",
        payload: {
          title: videoData.title,
          url: videoData.url,
          tag: tag || null,
        },
      },
      (response) => {
        if (chrome.runtime.lastError) {
          setButtonState(btn, "idle");
          showToast("Erro ao comunicar com a extensão LaterBox.", "error");
          return;
        }

        if (response?.ok) {
          savedUrlsInSession.add(response.url || videoData.url);
          setButtonState(btn, "saved", tag ? `Salvo · ${tag}` : "Salvo");
          showToast(
            tag ? `Salvo em "${tag}"!` : "Vídeo salvo no LaterBox!",
            "success"
          );
        } else {
          setButtonState(btn, "idle");
          showToast(response?.error || "Não foi possível salvar o vídeo.", "error");
        }
      }
    );
  }

  function positionPopover(popover, anchorBtn) {
    const rect = anchorBtn.getBoundingClientRect();
    const popWidth = 260;
    const margin = 12;

    let left = rect.left;
    if (left + popWidth > window.innerWidth - margin) {
      left = window.innerWidth - popWidth - margin;
    }
    if (left < margin) left = margin;

    popover.style.left = `${left}px`;
    popover.style.top = `${rect.bottom + 6}px`;

    requestAnimationFrame(() => {
      const popRect = popover.getBoundingClientRect();
      if (popRect.bottom > window.innerHeight - margin) {
        const aboveTop = rect.top - popRect.height - 6;
        popover.style.top = `${Math.max(margin, aboveTop)}px`;
      }
    });
  }

  function openCategoryPopover(btn, videoData) {
    closePopover();

    const popover = document.createElement("div");
    popover.className = "laterbox-popover";
    popover.id = "laterbox-category-popover";

    const stopBubble = (e) => e.stopPropagation();
    popover.addEventListener("click", stopBubble);
    popover.addEventListener("mousedown", stopBubble);
    popover.addEventListener("pointerdown", stopBubble);

    const header = document.createElement("div");
    header.className = "laterbox-popover-header";

    const title = document.createElement("span");
    title.className = "laterbox-popover-title";
    title.textContent = "Salvar em categoria";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "laterbox-popover-close";
    closeBtn.setAttribute("aria-label", "Fechar");
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", closePopover);

    header.append(title, closeBtn);

    const listEl = document.createElement("div");
    listEl.className = "laterbox-popover-list";
    listEl.innerHTML = '<div class="laterbox-popover-empty">Carregando categorias...</div>';

    const form = document.createElement("form");
    form.className = "laterbox-popover-form";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "laterbox-popover-input";
    input.placeholder = "Nova categoria...";
    input.maxLength = 40;

    const createBtn = document.createElement("button");
    createBtn.type = "submit";
    createBtn.className = "laterbox-popover-create";
    createBtn.textContent = "Criar";

    form.append(input, createBtn);

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const newCategory = input.value.trim();
      if (!newCategory) return;

      createBtn.disabled = true;
      createBtn.textContent = "...";

      chrome.runtime.sendMessage(
        { type: "CREATE_CATEGORY", payload: { name: newCategory } },
        () => {
          saveVideoWithCategory(btn, videoData, newCategory);
        }
      );
    });

    const noneBtn = document.createElement("button");
    noneBtn.type = "button";
    noneBtn.className = "laterbox-popover-none";
    noneBtn.textContent = "Salvar sem categoria";
    noneBtn.addEventListener("click", () => {
      saveVideoWithCategory(btn, videoData, null);
    });

    popover.append(header, listEl, form, noneBtn);
    document.body.appendChild(popover);
    activePopover = popover;
    positionPopover(popover, btn);

    chrome.runtime.sendMessage({ type: "GET_CATEGORIES" }, (response) => {
      if (!activePopover || activePopover !== popover) return;

      if (chrome.runtime.lastError || !response?.ok) {
        const errMsg = response?.error || "Faça login na extensão LaterBox para ver suas categorias.";
        listEl.innerHTML = "";
        const empty = document.createElement("div");
        empty.className = "laterbox-popover-empty";
        empty.textContent = errMsg;
        listEl.appendChild(empty);
        return;
      }

      const categories = response.categories || [];
      listEl.innerHTML = "";

      if (categories.length === 0) {
        const empty = document.createElement("div");
        empty.className = "laterbox-popover-empty";
        empty.textContent = "Nenhuma categoria ainda. Crie uma abaixo!";
        listEl.appendChild(empty);
        return;
      }

      categories.forEach((catName) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "laterbox-popover-item";
        item.textContent = catName;
        item.addEventListener("click", () => {
          saveVideoWithCategory(btn, videoData, catName);
        });
        listEl.appendChild(item);
      });
    });
  }

  function attachButtonToCard(card) {
    // Evita injetar duas vezes quando um renderer contem outro (ex: ytd-rich-item-renderer > yt-lockup-view-model)
    if (card.parentElement?.closest(CARD_SELECTOR)) return;

    const data = extractCardData(card);
    if (!data) return;

    const host = findButtonHost(card);
    if (!host) return;

    const existingBtn = card.querySelector(".laterbox-save-btn");
    if (existingBtn) {
      // Atualiza estado caso o YouTube tenha reciclado o card DOM para outro vídeo
      const isSaved = savedUrlsInSession.has(data.url);
      if (isSaved && !existingBtn.classList.contains("is-saved")) {
        setButtonState(existingBtn, "saved");
      } else if (!isSaved && existingBtn.classList.contains("is-saved")) {
        setButtonState(existingBtn, "idle");
      }
      return;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "laterbox-save-btn";
    btn.setAttribute("aria-label", "Salvar vídeo no LaterBox");
    setButtonState(btn, savedUrlsInSession.has(data.url) ? "saved" : "idle");

    const stopNav = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    btn.addEventListener("mousedown", stopNav);
    btn.addEventListener("pointerdown", stopNav);
    btn.addEventListener("mouseup", stopNav);

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();

      const freshData = extractCardData(card);
      if (!freshData?.url) {
        showToast("Não foi possível identificar o vídeo.", "error");
        return;
      }

      if (savedUrlsInSession.has(freshData.url)) {
        setButtonState(btn, "saved");
        showToast("Este vídeo já foi salvo nesta sessão.", "success");
        return;
      }

      openCategoryPopover(btn, freshData);
    });

    host.appendChild(btn);
  }

  function scanCards() {
    scanScheduled = false;
    const cards = document.querySelectorAll(CARD_SELECTOR);
    cards.forEach((card) => attachButtonToCard(card));
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    setTimeout(scanCards, 180);
  }

  // Ouve notificacoes enviadas pelo menu de contexto (background.js)
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "LATERBOX_TOAST" && message.payload) {
      const { message: text, type, url } = message.payload;
      if (type === "success" && url) {
        savedUrlsInSession.add(url);
        scanCards();
      }
      showToast(text, type || "success");
    }
  });

  const observer = new MutationObserver(() => {
    scheduleScan();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href"],
  });

  document.addEventListener("click", (e) => {
    if (activePopover && !activePopover.contains(e.target) && !e.target.closest(".laterbox-save-btn")) {
      closePopover();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePopover();
  });

  window.addEventListener("yt-navigate-finish", () => {
    closePopover();
    scheduleScan();
    setTimeout(scanCards, 700);
  });

  scanCards();
  setTimeout(scanCards, 800);
  setTimeout(scanCards, 2000);
})();
