/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Ctrl+Tab com miniaturas para o Zen.
// Port para mod (Sine / userChrome.js) do painel proposto no PR #12397 do
// zen-browser/desktop, de gordonn. Roda na janela principal (browser.xhtml).
//
// Prefs (about:config), todas opcionais:
//   zen.mods.ctrl-tab-previews.enabled         (bool, padrão true)
//   zen.mods.ctrl-tab-previews.sort-by-recent  (bool, padrão true)  ordem de uso recente
//   zen.mods.ctrl-tab-previews.show-pending    (bool, padrão true)  mostra abas descarregadas
//     (fixadas e essenciais descarregadas nunca aparecem)

(() => {
  "use strict";

  if (window.gZenCtrlTabPreviews) {
    return;
  }

  const PREF_ROOT = "zen.mods.ctrl-tab-previews.";
  const getPref = (name, fallback) =>
    Services.prefs.getBoolPref(PREF_ROOT + name, fallback);

  const lazy = {};
  ChromeUtils.defineESModuleGetters(lazy, {
    PageThumbs: "resource://gre/modules/PageThumbs.sys.mjs",
    PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  });

  // O caminho do módulo PanelMultiView mudou entre versões do Firefox
  // (resource:/// -> moz-src:///). A janela do navegador já expõe o objeto
  // global, então ele é usado primeiro; os caminhos ficam só de reserva.
  ChromeUtils.defineLazyGetter(lazy, "PanelMultiView", () => {
    if (window.PanelMultiView) {
      return window.PanelMultiView;
    }
    const paths = [
      "moz-src:///browser/components/customizableui/PanelMultiView.sys.mjs",
      "resource:///modules/PanelMultiView.sys.mjs",
    ];
    for (const path of paths) {
      try {
        return ChromeUtils.importESModule(path).PanelMultiView;
      } catch {}
    }
    throw new Error("[ctrl-tab-previews] PanelMultiView não encontrado");
  });

  const PANEL_PADDING = 14;
  const STAGE_PADDING_Y = 16;
  const CARD_PADDING = 5;
  const FOOTER_HEIGHT = 38;
  const FOOTER_GAP = 10;
  const MAX_DOTS = 10;
  // Quantos cards de cada lado do selecionado ganham miniatura nova ao abrir.
  const CAPTURE_RADIUS = 2;
  // Largura em que as miniaturas são capturadas (o dobro do card, para telas retina).
  const CAPTURE_WIDTH = 560;

  // Posição de cada card conforme a distância até o selecionado.
  // x é em múltiplos da largura do card.
  const SLOTS = [
    { x: 0, scale: 1, opacity: 1 },
    { x: 0.6, scale: 0.84, opacity: 0.92 },
    { x: 1.02, scale: 0.7, opacity: 0.5 },
    { x: 1.3, scale: 0.6, opacity: 0 },
  ];

  const CSS = `
    #zen-ctrl-tab-panel {
      --panel-padding: ${PANEL_PADDING}px;
      --panel-border-radius: 20px;
      --zen-ctrl-tab-accent: var(--zen-primary-color, AccentColor);
      --zen-ctrl-tab-card-bg: color-mix(in srgb, var(--panel-background, Canvas) 88%, white);
      --zen-ctrl-tab-ease: cubic-bezier(0.22, 0.8, 0.24, 1);
      width: fit-content;
      height: fit-content;
    }
    #zen-ctrl-tab-panel .panel-viewcontainer,
    #zen-ctrl-tab-panel .panel-viewstack {
      display: flex;
      flex-direction: column;
      width: 100%;
    }
    #zen-ctrl-tab-panel-content {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: ${FOOTER_GAP}px;
    }
    #zen-ctrl-tab-panel-content.zen-ctrl-tab-panel-opening {
      animation: zen-ctrl-tab-in 200ms var(--zen-ctrl-tab-ease) both;
    }
    @keyframes zen-ctrl-tab-in {
      from { opacity: 0; transform: scale(0.96); }
      to { opacity: 1; transform: none; }
    }

    /* Palco dos cards */
    .zen-ctrl-tab-panel-stage {
      position: relative;
      overflow: hidden;
      flex-shrink: 0;
      mask-image: linear-gradient(to right, transparent, black 7%, black 93%, transparent);
    }
    .zen-ctrl-tab-panel-card {
      position: absolute;
      box-sizing: border-box;
      padding: ${CARD_PADDING}px;
      border-radius: 14px;
      background: var(--zen-ctrl-tab-card-bg);
      box-shadow:
        0 1px 2px rgba(0, 0, 0, 0.08),
        0 4px 14px rgba(0, 0, 0, 0.12);
      cursor: pointer;
      transform-origin: center center;
      will-change: transform, opacity;
      transition:
        transform 320ms var(--zen-ctrl-tab-ease),
        opacity 240ms var(--zen-ctrl-tab-ease),
        box-shadow 240ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-card.zen-ctrl-tab-panel-selected {
      box-shadow:
        0 2px 5px rgba(0, 0, 0, 0.1),
        0 12px 30px rgba(0, 0, 0, 0.22);
    }
    .zen-ctrl-tab-panel-card.zen-ctrl-tab-panel-hidden {
      pointer-events: none;
    }
    .zen-ctrl-tab-panel-thumbnail {
      position: relative;
      overflow: hidden;
      width: 100%;
      height: 100%;
      box-sizing: border-box;
      border-radius: 10px;
      background: color-mix(in srgb, currentColor 5%, transparent);
      outline: 1px solid color-mix(in srgb, currentColor 10%, transparent);
      outline-offset: -1px;
    }
    .zen-ctrl-tab-panel-selected .zen-ctrl-tab-panel-thumbnail {
      outline: 2px solid var(--zen-ctrl-tab-accent);
      outline-offset: -2px;
    }
    .zen-ctrl-tab-panel-shot {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center top;
      opacity: 0;
      transition: opacity 200ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-shot.zen-ctrl-tab-panel-loaded {
      opacity: 1;
    }
    /* Abas descarregadas com miniatura antiga ficam levemente apagadas. */
    .zen-ctrl-tab-panel-unloaded .zen-ctrl-tab-panel-shot.zen-ctrl-tab-panel-loaded {
      opacity: 0.75;
    }

    /* Sem miniatura: favicon grande e título */
    .zen-ctrl-tab-panel-placeholder {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0 16px;
      text-align: center;
      transition: opacity 200ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-has-shot .zen-ctrl-tab-panel-placeholder {
      opacity: 0;
    }
    .zen-ctrl-tab-panel-placeholder > img {
      width: 32px;
      height: 32px;
      -moz-context-properties: fill;
      fill: currentColor;
    }
    .zen-ctrl-tab-panel-placeholder > span {
      max-width: 100%;
      font-size: 12px;
      font-weight: 600;
      opacity: 0.7;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Favicon no canto dos cards laterais */
    .zen-ctrl-tab-panel-badge {
      position: absolute;
      top: 8px;
      left: 8px;
      width: 26px;
      height: 26px;
      box-sizing: border-box;
      padding: 5px;
      border-radius: 7px;
      background: var(--zen-ctrl-tab-card-bg);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.18);
      -moz-context-properties: fill;
      fill: currentColor;
      transition: opacity 200ms var(--zen-ctrl-tab-ease), transform 200ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-selected .zen-ctrl-tab-panel-badge,
    .zen-ctrl-tab-panel-card:not(.zen-ctrl-tab-panel-has-shot) .zen-ctrl-tab-panel-badge {
      opacity: 0;
      transform: scale(0.8);
    }

    /* Pílula com título e contador */
    .zen-ctrl-tab-panel-footer {
      display: flex;
      align-items: center;
      gap: 10px;
      box-sizing: border-box;
      height: ${FOOTER_HEIGHT}px;
      padding: 0 16px 0 12px;
      border-radius: 999px;
      background: var(--zen-ctrl-tab-card-bg);
      box-shadow:
        0 1px 2px rgba(0, 0, 0, 0.06),
        0 3px 10px rgba(0, 0, 0, 0.1);
      color: var(--zen-branding-bg-reverse, currentColor);
      -moz-text-fill-color: var(--zen-branding-bg-reverse, currentColor);
    }
    .zen-ctrl-tab-panel-footer-favicon {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      -moz-context-properties: fill;
      fill: currentColor;
    }
    .zen-ctrl-tab-panel-footer-title {
      max-width: 240px;
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .zen-ctrl-tab-panel-footer-title.zen-ctrl-tab-panel-swap {
      animation: zen-ctrl-tab-title 200ms var(--zen-ctrl-tab-ease);
    }
    @keyframes zen-ctrl-tab-title {
      from { opacity: 0; transform: translateY(3px); }
      to { opacity: 1; transform: none; }
    }
    .zen-ctrl-tab-panel-dots {
      display: flex;
      align-items: center;
      gap: 3px;
      margin-inline-start: 4px;
    }
    .zen-ctrl-tab-panel-dot {
      width: 5px;
      height: 5px;
      border-radius: 2.5px;
      background: currentColor;
      opacity: 0.25;
      transition:
        width 260ms var(--zen-ctrl-tab-ease),
        opacity 260ms var(--zen-ctrl-tab-ease),
        background-color 260ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-dot.zen-ctrl-tab-panel-active {
      width: 14px;
      opacity: 1;
      background: var(--zen-ctrl-tab-accent);
    }
    .zen-ctrl-tab-panel-counter {
      font-size: 13px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      opacity: 0.6;
      white-space: nowrap;
    }

    @media (prefers-reduced-motion: reduce) {
      .zen-ctrl-tab-panel-card,
      .zen-ctrl-tab-panel-dot,
      .zen-ctrl-tab-panel-badge,
      .zen-ctrl-tab-panel-shot,
      .zen-ctrl-tab-panel-placeholder {
        transition: none !important;
      }
      #zen-ctrl-tab-panel-content.zen-ctrl-tab-panel-opening,
      .zen-ctrl-tab-panel-footer-title.zen-ctrl-tab-panel-swap {
        animation: none !important;
      }
    }
  `;

  const PANEL_MARKUP = `
    <panel id="zen-ctrl-tab-panel"
           role="group"
           type="arrow"
           hidepopovertail="true"
           noautofocus="true"
           consumeoutsideclicks="true"
           animate="false"
           nonnative="">
      <panelmultiview id="zen-ctrl-tab-panel-multiview"
                      mainViewId="zen-ctrl-tab-panel-view">
        <panelview id="zen-ctrl-tab-panel-view"
                   class="cui-widget-panelview"
                   mainview-with-header="true">
          <vbox id="zen-ctrl-tab-panel-content"/>
        </panelview>
      </panelmultiview>
    </panel>
  `;

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

  const isUnloaded = tab =>
    tab.hasAttribute("pending") ||
    tab.hasAttribute("discarded") ||
    !tab.linkedPanel;

  const isPinnedOrEssential = tab =>
    tab.pinned || tab.hasAttribute("zen-essential");

  // URL da página da aba, inclusive de abas descarregadas.
  const getTabURL = tab => {
    try {
      const spec = tab.linkedBrowser?.currentURI?.spec;
      if (spec && spec !== "about:blank") {
        return spec;
      }
    } catch {}
    try {
      const state = JSON.parse(window.SessionStore.getTabState(tab));
      const entry = state.entries?.[(state.index || state.entries.length) - 1];
      return entry?.url || null;
    } catch {}
    return null;
  };

  const isCapturableURL = url =>
    !!url && /^(https?|file):/.test(url);

  class ZenCtrlTabPreviews {
    #isOpen = false;
    #currentIndex = 0;
    #tabList = [];
    // tab -> { src: blob URL, url: página capturada }
    #thumbnails = new Map();
    // Capturas em andamento, para não capturar a mesma aba duas vezes.
    #pendingCaptures = new Map();
    // Abas já recapturadas nesta abertura do painel.
    #freshThisSession = new Set();
    #cards = [];
    #layout = null;

    panel = null;
    content = null;
    footer = null;

    init() {
      this.#injectStyles();
      this.#injectPanel();

      const onKeyDown = e => this.#handleKeyDown(e);
      const onKeyUp = e => this.#handleKeyUp(e);
      const onTabClose = e => this.#removeThumbnail(e.target);
      const onTabSelect = e => this.#handleTabSelect(e);
      // Mantém no disco as miniaturas das abas abertas desta janela.
      const expirationFilter = callback =>
        callback(
          Array.from(gBrowser.tabs, getTabURL).filter(isCapturableURL)
        );

      window.addEventListener("keydown", onKeyDown, true);
      window.addEventListener("keyup", onKeyUp, true);
      window.addEventListener("TabClose", onTabClose);
      window.addEventListener("TabSelect", onTabSelect);
      lazy.PageThumbs.addExpirationFilter(expirationFilter);

      window.addEventListener(
        "unload",
        () => {
          window.removeEventListener("keydown", onKeyDown, true);
          window.removeEventListener("keyup", onKeyUp, true);
          window.removeEventListener("TabClose", onTabClose);
          window.removeEventListener("TabSelect", onTabSelect);
          lazy.PageThumbs.removeExpirationFilter(expirationFilter);
          for (const { src } of this.#thumbnails.values()) {
            URL.revokeObjectURL(src);
          }
          this.#thumbnails.clear();
        },
        { once: true }
      );
    }

    #injectStyles() {
      const uri = "data:text/css;charset=utf-8," + encodeURIComponent(CSS);
      window.windowUtils.loadSheetUsingURIString(
        uri,
        window.windowUtils.AUTHOR_SHEET
      );
    }

    #injectPanel() {
      document.getElementById("zen-ctrl-tab-panel")?.remove();
      const fragment = window.MozXULElement.parseXULToFragment(PANEL_MARKUP);
      const popupSet =
        document.getElementById("mainPopupSet") || document.documentElement;
      popupSet.appendChild(fragment);
      this.panel = document.getElementById("zen-ctrl-tab-panel");
      this.content = document.getElementById("zen-ctrl-tab-panel-content");
    }

    #handleKeyDown(event) {
      if (!getPref("enabled", true)) {
        return;
      }

      if (this.#isOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.#close(false);
          return;
        }
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.#move(event.key === "ArrowRight" ? 1 : -1);
          return;
        }
      }

      if (!(event.ctrlKey && event.key === "Tab")) {
        return;
      }

      // Impede o Ctrl+Tab padrão (painel do Firefox ou troca direta de aba).
      event.preventDefault();
      event.stopImmediatePropagation();

      if (!this.#isOpen) {
        this.#open(event.shiftKey);
      } else {
        this.#move(event.shiftKey ? -1 : 1);
      }
    }

    #handleKeyUp(event) {
      if (this.#isOpen && event.key === "Control") {
        this.#close();
      }
    }

    // Ao sair de uma aba, guarda uma miniatura dela: na memória, para o
    // painel abrir já com a imagem certa, e no disco, para ela continuar
    // aparecendo depois que a aba for descarregada ou o Zen reiniciar.
    #handleTabSelect(event) {
      const previous = event.detail?.previousTab;
      if (!previous || previous.closing || isUnloaded(previous)) {
        return;
      }
      this.#capture(previous).catch(() => {});
      this.#storeOnDisk(previous).catch(() => {});
    }

    // Tamanhos calculados a cada abertura, conforme a janela.
    #computeLayout() {
      const maxPanelWidth = window.innerWidth - 64;
      const aspectRatio = this.#getAspectRatio();

      let cardWidth = clamp(window.innerWidth * 0.2, 180, 290);
      // O palco ideal mostra o card central e dois de cada lado.
      const stageWidth = Math.round(
        Math.min(cardWidth * 2.85, maxPanelWidth - PANEL_PADDING * 2)
      );
      if (stageWidth < cardWidth * 1.6) {
        cardWidth = stageWidth / 1.6;
      }
      cardWidth = Math.round(cardWidth);
      const thumbnailHeight = Math.round(
        (cardWidth - CARD_PADDING * 2) / aspectRatio
      );
      const cardHeight = thumbnailHeight + CARD_PADDING * 2;
      const stageHeight = cardHeight + STAGE_PADDING_Y * 2;

      return {
        cardWidth,
        cardHeight,
        stageWidth,
        stageHeight,
        panelWidth: stageWidth + PANEL_PADDING * 2,
        panelHeight:
          stageHeight + FOOTER_GAP + FOOTER_HEIGHT + PANEL_PADDING * 2,
      };
    }

    #getAspectRatio() {
      const rect = gBrowser.tabbox.getBoundingClientRect();
      return clamp(rect.width / rect.height || 16 / 10, 1.25, 2);
    }

    #collectTabs() {
      const showPending = getPref("show-pending", true);
      return Array.from(gBrowser.tabs).filter(tab => {
        if (tab.closing || !tab.visible || tab.hasAttribute("zen-empty-tab")) {
          return false;
        }
        if (tab === gBrowser.selectedTab) {
          return true;
        }
        const unloaded = isUnloaded(tab);
        // Fixadas e essenciais descarregadas não entram na lista.
        if (unloaded && isPinnedOrEssential(tab)) {
          return false;
        }
        if (unloaded && !showPending) {
          return false;
        }
        return true;
      });
    }

    #open(shiftKey = false) {
      if (this.#isOpen) {
        return;
      }

      this.#tabList = this.#collectTabs();
      if (this.#tabList.length <= 1) {
        return;
      }

      if (getPref("sort-by-recent", true)) {
        this.#tabList.sort((a, b) => b.lastAccessed - a.lastAccessed);
        // A aba atual sempre fica na primeira posição.
        const selectedIndex = this.#tabList.indexOf(gBrowser.selectedTab);
        if (selectedIndex > 0) {
          this.#tabList.splice(selectedIndex, 1);
          this.#tabList.unshift(gBrowser.selectedTab);
        }
      }

      const initialCardIndex = this.#tabList.indexOf(gBrowser.selectedTab);
      const length = this.#tabList.length;

      if (shiftKey) {
        this.#currentIndex =
          initialCardIndex >= 0
            ? (initialCardIndex - 1 + length) % length
            : length - 1;
      } else {
        this.#currentIndex =
          initialCardIndex >= 0 ? (initialCardIndex + 1) % length : 0;
      }

      this.#isOpen = true;
      this.#freshThisSession.clear();
      this.#layout = this.#computeLayout();

      // O painel abre na hora com a melhor imagem disponível; as miniaturas
      // novas entram com fade conforme ficam prontas.
      this.#build();
      this.#refreshNearby();

      const { panelWidth, panelHeight } = this.#layout;
      const centerX = Math.max(0, (window.innerWidth - panelWidth) / 2);
      const centerY = Math.max(0, (window.innerHeight - panelHeight) / 2);

      this.panel.addEventListener(
        "popuphidden",
        () => {
          this.#close(false);
        },
        { once: true }
      );

      requestAnimationFrame(() => {
        if (!this.#isOpen) {
          return;
        }
        try {
          lazy.PanelMultiView.openPopup(this.panel, document.documentElement, {
            position: "overlap",
            triggerEvent: null,
            x: centerX,
            y: centerY,
          }).catch(err =>
            console.error("[ctrl-tab-previews] falha ao abrir o painel:", err)
          );
        } catch (err) {
          console.error("[ctrl-tab-previews] falha ao abrir o painel:", err);
          this.#close(false);
        }
      });
    }

    #close(switchTab = true) {
      if (!this.#isOpen) {
        return;
      }

      const selectedTab = this.#tabList[this.#currentIndex];
      if (
        switchTab &&
        selectedTab &&
        !selectedTab.closing &&
        selectedTab !== gBrowser.selectedTab
      ) {
        gBrowser.selectedTab = selectedTab;
      }

      this.#isOpen = false;
      this.#currentIndex = 0;
      this.#tabList = [];
      this.#cards = [];
      this.#layout = null;
      this.footer = null;
      this.#freshThisSession.clear();
      this.panel.hidePopup();
    }

    // ---- Miniaturas ----

    // Captura a aba na memória. Usa a mesma captura das prévias de aba do
    // Firefox, que funciona em abas em segundo plano; a antiga fica de reserva.
    #capture(tab) {
      if (tab.closing || isUnloaded(tab) || !tab.linkedBrowser) {
        return Promise.resolve(null);
      }
      const running = this.#pendingCaptures.get(tab);
      if (running) {
        return running;
      }

      const task = (async () => {
        const browser = tab.linkedBrowser;
        const url = browser.currentURI?.spec;
        const canvas = document.createElement("canvas");
        canvas.width = CAPTURE_WIDTH;
        canvas.height = Math.round(CAPTURE_WIDTH / this.#getAspectRatio());

        let ok = false;
        if (typeof lazy.PageThumbs.captureTabPreviewThumbnail === "function") {
          try {
            ok = await lazy.PageThumbs.captureTabPreviewThumbnail(
              browser,
              canvas
            );
          } catch (err) {
            console.warn("[ctrl-tab-previews] captura de prévia falhou:", err);
          }
        }
        if (!ok) {
          try {
            await lazy.PageThumbs.captureToCanvas(browser, canvas, {
              fullViewport: true,
              targetWidth: CAPTURE_WIDTH,
            });
            ok = true;
          } catch (err) {
            console.warn("[ctrl-tab-previews] falha ao capturar:", err);
          }
        }
        if (!ok || tab.closing) {
          return null;
        }

        const blob = await new Promise(resolve =>
          canvas.toBlob(resolve, "image/jpeg", 0.88)
        );
        if (!blob || tab.closing) {
          return null;
        }

        const entry = { src: URL.createObjectURL(blob), url };
        const old = this.#thumbnails.get(tab);
        if (old) {
          URL.revokeObjectURL(old.src);
        }
        this.#thumbnails.set(tab, entry);
        return entry;
      })().finally(() => this.#pendingCaptures.delete(tab));

      this.#pendingCaptures.set(tab, task);
      return task;
    }

    async #storeOnDisk(tab) {
      const browser = tab.linkedBrowser;
      if (
        !browser ||
        window.PrivateBrowsingUtils?.isWindowPrivate(window) ||
        !isCapturableURL(browser.currentURI?.spec)
      ) {
        return;
      }
      if (!(await lazy.PageThumbs.shouldStoreThumbnail(browser))) {
        return;
      }
      await lazy.PageThumbs.captureAndStoreIfStale(browser);
    }

    #removeThumbnail(tab) {
      const entry = this.#thumbnails.get(tab);
      if (entry) {
        URL.revokeObjectURL(entry.src);
      }
      this.#thumbnails.delete(tab);
    }

    // Melhor imagem que já temos para a aba, sem capturar nada.
    #getKnownThumbnail(tab) {
      const url = getTabURL(tab);
      const entry = this.#thumbnails.get(tab);
      if (entry && (!url || !entry.url || entry.url === url)) {
        return entry.src;
      }
      if (isCapturableURL(url)) {
        // Miniatura salva no disco (vazia se não existir; o card trata o erro).
        return lazy.PageThumbs.getThumbnailURL(url);
      }
      return null;
    }

    // Recaptura as abas carregadas perto do card selecionado.
    #refreshNearby() {
      const length = this.#tabList.length;
      const indices = [0];
      for (let d = 1; d <= CAPTURE_RADIUS; d++) {
        indices.push(d, -d);
      }
      for (const delta of indices) {
        const index = (this.#currentIndex + delta + length) % length;
        const tab = this.#tabList[index];
        if (!tab || this.#freshThisSession.has(tab) || isUnloaded(tab)) {
          continue;
        }
        this.#freshThisSession.add(tab);
        this.#capture(tab)
          .then(entry => {
            if (entry && this.#isOpen) {
              this.#setCardImage(this.#cards[this.#tabList.indexOf(tab)], entry.src);
            }
          })
          .catch(() => {});
      }
    }

    // ---- Interface ----

    #getIcon(tab) {
      const defaultFavicon = lazy.PlacesUtils.favicons.defaultFavicon.spec;
      const iconSrc = gBrowser.getIcon(tab) || defaultFavicon;
      if (iconSrc.startsWith("chrome://branding/content/")) {
        return "chrome://browser/skin/zen-icons/new-tab-image.svg";
      }
      return iconSrc;
    }

    #setCardImage(card, src) {
      if (!card || !src) {
        return;
      }
      const shot = card.querySelector(".zen-ctrl-tab-panel-shot");
      if (shot.getAttribute("src") === src) {
        return;
      }
      shot.onload = () => {
        shot.classList.add("zen-ctrl-tab-panel-loaded");
        card.classList.add("zen-ctrl-tab-panel-has-shot");
      };
      shot.onerror = () => {
        // Só volta ao favicon se ainda não havia nenhuma imagem boa.
        if (!shot.classList.contains("zen-ctrl-tab-panel-loaded")) {
          card.classList.remove("zen-ctrl-tab-panel-has-shot");
        }
      };
      shot.src = src;
    }

    #build() {
      if (!this.content) {
        return;
      }
      const { cardWidth, cardHeight, stageWidth, stageHeight } = this.#layout;

      const stage = document.createElement("div");
      stage.className = "zen-ctrl-tab-panel-stage";
      stage.style.width = `${stageWidth}px`;
      stage.style.height = `${stageHeight}px`;

      this.#cards = this.#tabList.map((tab, index) => {
        const card = document.createElement("div");
        card.className = "zen-ctrl-tab-panel-card";
        card.style.width = `${cardWidth}px`;
        card.style.height = `${cardHeight}px`;
        card.style.left = `${(stageWidth - cardWidth) / 2}px`;
        card.style.top = `${STAGE_PADDING_Y}px`;
        if (isUnloaded(tab)) {
          card.classList.add("zen-ctrl-tab-panel-unloaded");
        }

        const thumbnailContainer = document.createElement("div");
        thumbnailContainer.className = "zen-ctrl-tab-panel-thumbnail";

        const icon = this.#getIcon(tab);

        const placeholder = document.createElement("div");
        placeholder.className = "zen-ctrl-tab-panel-placeholder";
        const bigIcon = document.createElement("img");
        bigIcon.src = icon;
        const label = document.createElement("span");
        label.textContent = tab.label;
        placeholder.append(bigIcon, label);

        const shot = document.createElement("img");
        shot.className = "zen-ctrl-tab-panel-shot";

        const badge = document.createElement("img");
        badge.className = "zen-ctrl-tab-panel-badge";
        badge.src = icon;

        thumbnailContainer.append(placeholder, shot, badge);
        card.appendChild(thumbnailContainer);

        this.#setCardImage(card, this.#getKnownThumbnail(tab));

        card.addEventListener("click", () => {
          this.#currentIndex = index;
          this.#close();
        });

        stage.appendChild(card);
        return card;
      });

      this.footer = this.#buildFooter();
      this.content.replaceChildren(stage, this.footer.root);

      // Reinicia a animação de entrada.
      this.content.classList.remove("zen-ctrl-tab-panel-opening");
      void this.content.offsetWidth;
      this.content.classList.add("zen-ctrl-tab-panel-opening");

      this.#render({ animate: false });
    }

    #buildFooter() {
      const root = document.createElement("div");
      root.className = "zen-ctrl-tab-panel-footer";

      const favicon = document.createElement("img");
      favicon.className = "zen-ctrl-tab-panel-footer-favicon";

      const title = document.createElement("div");
      title.className = "zen-ctrl-tab-panel-footer-title";
      title.addEventListener("animationend", () =>
        title.classList.remove("zen-ctrl-tab-panel-swap")
      );

      root.append(favicon, title);

      const dots = [];
      if (this.#tabList.length <= MAX_DOTS) {
        const dotsContainer = document.createElement("div");
        dotsContainer.className = "zen-ctrl-tab-panel-dots";
        for (let i = 0; i < this.#tabList.length; i++) {
          const dot = document.createElement("div");
          dot.className = "zen-ctrl-tab-panel-dot";
          dotsContainer.appendChild(dot);
          dots.push(dot);
        }
        root.appendChild(dotsContainer);
      }

      const counter = document.createElement("div");
      counter.className = "zen-ctrl-tab-panel-counter";
      root.appendChild(counter);

      return { root, favicon, title, dots, counter };
    }

    // Distância circular do card até o selecionado (negativo = à esquerda).
    #offsetOf(index) {
      const length = this.#tabList.length;
      let offset = (index - this.#currentIndex + length) % length;
      if (offset > length / 2) {
        offset -= length;
      }
      return offset;
    }

    #render({ animate = true } = {}) {
      const { cardWidth } = this.#layout;

      this.#cards.forEach((card, index) => {
        const offset = this.#offsetOf(index);
        const distance = Math.abs(offset);
        const slot = SLOTS[Math.min(distance, SLOTS.length - 1)];
        const x = Math.sign(offset) * slot.x * cardWidth;

        const previous = Number(card.dataset.offset);
        // Cards que dão a volta no carrossel trocam de lado sem atravessar a tela.
        const jump =
          !animate || Number.isNaN(previous) || Math.abs(previous - offset) > 1;
        if (jump) {
          card.style.transition = "none";
        }

        card.dataset.offset = offset;
        card.style.transform = `translateX(${x}px) scale(${slot.scale})`;
        card.style.opacity = slot.opacity;
        card.style.zIndex = String(100 - distance);
        card.classList.toggle("zen-ctrl-tab-panel-selected", offset === 0);
        card.classList.toggle("zen-ctrl-tab-panel-hidden", slot.opacity === 0);

        if (jump) {
          void card.offsetWidth;
          card.style.transition = "";
        }
      });

      this.#renderFooter(animate);
    }

    #renderFooter(animate) {
      const footer = this.footer;
      const tab = this.#tabList[this.#currentIndex];
      if (!footer || !tab) {
        return;
      }

      footer.favicon.src = this.#getIcon(tab);
      footer.title.textContent = tab.label;
      if (animate) {
        footer.title.classList.remove("zen-ctrl-tab-panel-swap");
        void footer.title.offsetWidth;
        footer.title.classList.add("zen-ctrl-tab-panel-swap");
      }

      footer.dots.forEach((dot, index) => {
        dot.classList.toggle(
          "zen-ctrl-tab-panel-active",
          index === this.#currentIndex
        );
      });

      footer.counter.textContent = `${this.#currentIndex + 1} / ${this.#tabList.length}`;
    }

    #move(step) {
      const length = this.#tabList.length;
      if (!length) {
        return;
      }
      this.#currentIndex = (this.#currentIndex + step + length) % length;
      if (this.#cards.length) {
        this.#render();
        this.#refreshNearby();
      }
    }
  }

  const start = () => {
    try {
      window.gZenCtrlTabPreviews = new ZenCtrlTabPreviews();
      window.gZenCtrlTabPreviews.init();
    } catch (err) {
      console.error("[ctrl-tab-previews] falha ao iniciar:", err);
    }
  };

  if (window.gBrowserInit?.delayedStartupFinished) {
    start();
  } else {
    const observer = (subject, topic) => {
      if (topic === "browser-delayed-startup-finished" && subject === window) {
        Services.obs.removeObserver(observer, topic);
        start();
      }
    };
    Services.obs.addObserver(observer, "browser-delayed-startup-finished");
  }
})();