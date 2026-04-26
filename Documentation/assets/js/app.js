(function initDocsSite() {
  const STORAGE_KEYS = {
    language: "docs-language",
    page: "docs-page"
  };

  const docsData = {
    "pt-BR": {
      ui: {
        sidebarTitle: "Documentacao",
        topTitle: "Documentacao da Engine",
        languageLabel: "Idioma",
        searchLabel: "Pesquisar",
        searchPlaceholder: "Pesquisar no sumario",
        noSearchResults: "Nenhum resultado encontrado."
      },
      pages: [
        { id: "Como navegar na engine", title: "Visao geral de navegacao", file: "./content/pt-BR/pages/intro-navigation.html" },
        { id: "Como navegar na engine", title: "Navegacao basica na EDGE", file: "./content/pt-BR/pages/basic-edge-navigation.html" },
        { id: "Como navegar na engine", title: "Navegacao basica na EDGE 2", file: "./content/pt-BR/pages/seilaTestando.html" }
      ]
    },
    "en-US": {
      ui: {
        sidebarTitle: "Documentation",
        topTitle: "Engine Documentation",
        languageLabel: "Language",
        searchLabel: "Search",
        searchPlaceholder: "Search in summary",
        noSearchResults: "No results found."
      },
      pages: [
        { id: "How to navigate the engine", title: "Navigation overview", file: "./content/en-US/pages/intro-navigation.html" },
        { id: "How to navigate the engine", title: "Basic navigation in EDGE", file: "./content/en-US/pages/basic-edge-navigation.html" }
      ]
    }
  };

  const supportedLanguages = Object.keys(docsData);

  const nodes = {
    htmlRoot: document.documentElement,
    summaryNav: document.getElementById("summary-nav"),
    summaryEmpty: document.getElementById("summary-empty"),
    sidebarTitle: document.getElementById("sidebar-title"),
    topTitle: document.getElementById("top-title"),
    languageLabel: document.getElementById("language-label"),
    languageSelect: document.getElementById("language-select"),
    searchLabel: document.getElementById("search-label"),
    summarySearch: document.getElementById("summary-search"),
    docTitle: document.getElementById("doc-title"),
    docFrame: document.getElementById("doc-frame")
  };

  let currentLanguage = readStorage(STORAGE_KEYS.language, supportedLanguages[0]);
  if (!docsData[currentLanguage]) currentLanguage = supportedLanguages[0];

  let currentPageKey = readStorage(STORAGE_KEYS.page, "");
  let searchQuery = "";

  nodes.htmlRoot.setAttribute("data-theme", "dark");

  fillLanguageSelect();
  renderAll();

  nodes.languageSelect.addEventListener("change", () => {
    currentLanguage = nodes.languageSelect.value;
    writeStorage(STORAGE_KEYS.language, currentLanguage);
    renderAll();
  });

  nodes.summarySearch.addEventListener("input", () => {
    searchQuery = normalizeText(nodes.summarySearch.value);
    renderAll();
  });

  function fillLanguageSelect() {
    nodes.languageSelect.innerHTML = "";
    supportedLanguages.forEach((code) => {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = code;
      nodes.languageSelect.appendChild(option);
    });
    nodes.languageSelect.value = currentLanguage;
  }

  function renderAll() {
    const langData = docsData[currentLanguage];
    const ui = langData.ui;

    nodes.sidebarTitle.textContent = ui.sidebarTitle;
    nodes.topTitle.textContent = ui.topTitle;
    nodes.languageLabel.textContent = ui.languageLabel;
    nodes.searchLabel.textContent = ui.searchLabel;
    nodes.summarySearch.placeholder = ui.searchPlaceholder;

    const filteredPages = (langData.pages || []).filter((page) => {
      if (!searchQuery) return true;
      const haystack = normalizeText(`${page.id} ${page.title} ${page.file}`);
      return haystack.includes(searchQuery);
    });

    if (filteredPages.length > 0 && !filteredPages.some((p) => pageKey(p) === currentPageKey)) {
      currentPageKey = pageKey(filteredPages[0]);
      writeStorage(STORAGE_KEYS.page, currentPageKey);
    }

    renderSummary(filteredPages, ui.noSearchResults);
    renderPage(filteredPages);
  }

  function renderSummary(pages, emptyMessage) {
    nodes.summaryNav.innerHTML = "";

    if (!pages.length) {
      nodes.summaryEmpty.hidden = false;
      nodes.summaryEmpty.textContent = emptyMessage;
      return;
    }

    nodes.summaryEmpty.hidden = true;
    nodes.summaryEmpty.textContent = "";

    const grouped = new Map();
    pages.forEach((page) => {
      if (!grouped.has(page.id)) grouped.set(page.id, []);
      grouped.get(page.id).push(page);
    });

    grouped.forEach((groupPages, category) => {
      const groupWrap = document.createElement("section");
      groupWrap.className = "summary-group";

      const groupTitle = document.createElement("h3");
      groupTitle.className = "summary-group-title";
      groupTitle.textContent = category;
      groupWrap.appendChild(groupTitle);

      groupPages.forEach((page) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "summary-link" + (pageKey(page) === currentPageKey ? " is-active" : "");
        btn.textContent = page.title;
        btn.addEventListener("click", () => {
          currentPageKey = pageKey(page);
          writeStorage(STORAGE_KEYS.page, currentPageKey);
          renderAll();
        });
        groupWrap.appendChild(btn);
      });

      nodes.summaryNav.appendChild(groupWrap);
    });
  }

  function renderPage(filteredPages) {
    const selected = filteredPages.find((page) => pageKey(page) === currentPageKey) || filteredPages[0];

    if (!selected) {
      nodes.docTitle.textContent = "";
      nodes.docFrame.removeAttribute("src");
      nodes.docFrame.setAttribute("srcdoc", "");
      return;
    }

    currentPageKey = pageKey(selected);
    writeStorage(STORAGE_KEYS.page, currentPageKey);

    nodes.docTitle.textContent = selected.title;
    nodes.docFrame.removeAttribute("srcdoc");
    nodes.docFrame.onload = () => applyDarkThemeToDocFrame();
    nodes.docFrame.src = selected.file;
  }

  function applyDarkThemeToDocFrame() {
    const frameDoc = nodes.docFrame && nodes.docFrame.contentDocument;
    if (!frameDoc || !frameDoc.head) return;

    let styleEl = frameDoc.getElementById("doc-frame-theme-style");
    if (!styleEl) {
      styleEl = frameDoc.createElement("style");
      styleEl.id = "doc-frame-theme-style";
      frameDoc.head.appendChild(styleEl);
    }

    styleEl.textContent = `
      :root { color-scheme: dark; }
      html, body {
        margin: 0;
        padding: 0;
        background: #171d26 !important;
        color: #edf3ff !important;
        font-family: "Segoe UI", "Noto Sans", sans-serif;
      }
      body { padding: 18px; line-height: 1.7; }
      p, li, span, div, label, small, strong, em, b, i { color: #edf3ff !important; }
      h1, h2, h3, h4, h5, h6 { color: #edf3ff !important; margin-top: 0; }
      img, video {
        max-width: 100%;
        height: auto;
        border: 1px solid #2e3a4b;
        border-radius: 10px;
        display: block;
      }
      figure { margin: 12px 0; }
      figcaption { color: #a6b2c5 !important; font-size: 13px; margin-top: 6px; }
      a { color: #7dc0ff !important; }
      code, pre {
        background: #232c39 !important;
        color: #edf3ff !important;
        border: 1px solid #2e3a4b;
        border-radius: 8px;
      }
      code { padding: 2px 6px; }
      pre { padding: 10px; overflow: auto; }
      table { border-collapse: collapse; }
      th, td { border: 1px solid #2e3a4b; padding: 6px 8px; color: #edf3ff !important; }
    `;
  }

  function pageKey(page) {
    return `${page.id}::${page.title}::${page.file}`;
  }

  function normalizeText(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }

  function readStorage(key, fallbackValue) {
    try {
      const value = window.localStorage.getItem(key);
      return value == null ? fallbackValue : value;
    } catch (_error) {
      return fallbackValue;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_error) {
      // Ignore storage errors.
    }
  }
})();

