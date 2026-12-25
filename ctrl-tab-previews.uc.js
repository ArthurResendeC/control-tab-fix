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
//   zen.mods.ctrl-tab-previews.show-pending    (bool, padrão true)  mostra abas descarregadas (sem miniatura)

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

  const PANEL_PADDING = 20;
  const STAGE_PADDING_Y = 28;
  const CARD_PADDING = 7;
  const FOOTER_HEIGHT = 48;
  const FOOTER_GAP = 18;
  const MAX_DOTS = 10;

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
      --panel-border-radius: 24px;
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
      animation: zen-ctrl-tab-in 220ms var(--zen-ctrl-tab-ease) both;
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
      border-radius: 18px;
      background: var(--zen-ctrl-tab-card-bg);
      box-shadow:
        0 1px 2px rgba(0, 0, 0, 0.08),
        0 6px 20px rgba(0, 0, 0, 0.12);
      cursor: pointer;
      transform-origin: center center;
      will-change: transform, opacity;
      transition:
        transform 340ms var(--zen-ctrl-tab-ease),
        opacity 260ms var(--zen-ctrl-tab-ease),
        box-shadow 260ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-card.zen-ctrl-tab-panel-selected {
      box-shadow:
        0 2px 6px rgba(0, 0, 0, 0.1),
        0 16px 40px rgba(0, 0, 0, 0.22);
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
      border-radius: 12px;
      background: color-mix(in srgb, currentColor 5%, transparent);
      outline: 1px solid color-mix(in srgb, currentColor 10%, transparent);
      outline-offset: -1px;
      transition: outline-color 260ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-selected .zen-ctrl-tab-panel-thumbnail {
      outline: 2.5px solid var(--zen-ctrl-tab-accent);
      outline-offset: -2.5px;
    }
    .zen-ctrl-tab-panel-thumbnail > img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center top;
    }

    /* Abas sem miniatura (descarregadas) */
    .zen-ctrl-tab-panel-placeholder {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 0 24px;
      text-align: center;
    }
    .zen-ctrl-tab-panel-placeholder > img {
      width: 40px;
      height: 40px;
      -moz-context-properties: fill;
      fill: currentColor;
    }
    .zen-ctrl-tab-panel-placeholder > span {
      max-width: 100%;
      font-size: 13px;
      font-weight: 600;
      opacity: 0.7;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Favicon no canto dos cards laterais */
    .zen-ctrl-tab-panel-badge {
      position: absolute;
      top: 14px;
      left: 14px;
      width: 34px;
      height: 34px;
      box-sizing: border-box;
      padding: 7px;
      border-radius: 9px;
      background: var(--zen-ctrl-tab-card-bg);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.18);
      -moz-context-properties: fill;
      fill: currentColor;
      transition: opacity 200ms var(--zen-ctrl-tab-ease), transform 200ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-selected .zen-ctrl-tab-panel-badge,
    .zen-ctrl-tab-panel-no-thumbnail .zen-ctrl-tab-panel-badge {
      opacity: 0;
      transform: scale(0.8);
    }

    /* Pílula com título e contador */
    .zen-ctrl-tab-panel-footer {
      display: flex;
      align-items: center;
      gap: 12px;
      box-sizing: border-box;
      height: ${FOOTER_HEIGHT}px;
      padding: 0 20px 0 16px;
      border-radius: 999px;
      background: var(--zen-ctrl-tab-card-bg);
      box-shadow:
        0 1px 2px rgba(0, 0, 0, 0.06),
        0 4px 14px rgba(0, 0, 0, 0.1);
      color: var(--zen-branding-bg-reverse, currentColor);
      -moz-text-fill-color: var(--zen-branding-bg-reverse, currentColor);
    }
    .zen-ctrl-tab-panel-footer-favicon {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
      -moz-context-properties: fill;
      fill: currentColor;
    }
    .zen-ctrl-tab-panel-footer-title {
      max-width: 320px;
      font-size: 15px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .zen-ctrl-tab-panel-footer-title.zen-ctrl-tab-panel-swap {
      animation: zen-ctrl-tab-title 220ms var(--zen-ctrl-tab-ease);
    }
    @keyframes zen-ctrl-tab-title {
      from { opacity: 0; transform: translateY(3px); }
      to { opacity: 1; transform: none; }
    }
    .zen-ctrl-tab-panel-dots {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-inline-start: 6px;
    }
    .zen-ctrl-tab-panel-dot {
      width: 6px;
      height: 6px;
      border-radius: 3px;
      background: currentColor;
      opacity: 0.25;
      transition:
        width 280ms var(--zen-ctrl-tab-ease),
        opacity 280ms var(--zen-ctrl-tab-ease),
        background-color 280ms var(--zen-ctrl-tab-ease);
    }
    .zen-ctrl-tab-panel-dot.zen-ctrl-tab-panel-active {
      width: 18px;
      opacity: 1;
      background: var(--zen-ctrl-tab-accent);
    }
    .zen-ctrl-tab-panel-counter {
      font-size: 15px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      opacity: 0.6;
      white-space: nowrap;
    }

    @media (prefers-reduced-motion: reduce) {
      .zen-ctrl-tab-panel-card,
      .zen-ctrl-tab-panel-dot,
      .zen-ctrl-tab-panel-badge {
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

  class ZenCtrlTabPreviews {
    #isOpen = false;
    #currentIndex = 0;
    #tabList = [];
    #thumbnailCache = new Map();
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
      const onTabClose = e => this.#removeThumbnail(e.target.linkedPanel);

      window.addEventListener("keydown", onKeyDown, true);
      window.addEventListener("keyup", onKeyUp, true);
      window.addEventListener("TabClose", onTabClose);

      window.addEventListener(
        "unload",
        () => {
          window.removeEventListener("keydown", onKeyDown, true);
          window.removeEventListener("keyup", onKeyUp, true);
          window.removeEventListener("TabClose", onTabClose);
          for (const url of this.#thumbnailCache.values()) {
            URL.revokeObjectURL(url);
          }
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

    // Tamanhos calculados a cada abertura, conforme a janela.
    #computeLayout() {
      const tabboxRect = gBrowser.tabbox.getBoundingClientRect();
      const aspectRatio = clamp(
        tabboxRect.width / tabboxRect.height || 16 / 10,
        1.25,
        2
      );
      const maxPanelWidth = window.innerWidth - 64;

      let cardWidth = clamp(window.innerWidth * 0.34, 240, 460);
      // O palco ideal mostra o card central e dois de cada lado.
      const idealStage = cardWidth * 2.85;
      const stageWidth = Math.round(
        Math.min(idealStage, maxPanelWidth - PANEL_PADDING * 2)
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
        aspectRatio,
        cardWidth,
        cardHeight,
        stageWidth,
        stageHeight,
        panelWidth: stageWidth + PANEL_PADDING * 2,
        panelHeight:
          stageHeight + FOOTER_GAP + FOOTER_HEIGHT + PANEL_PADDING * 2,
      };
    }

    async #open(shiftKey = false) {
      if (this.#isOpen) {
        return;
      }

      const sortByRecent = getPref("sort-by-recent", true);
      const showPending = getPref("show-pending", true);

      this.#tabList = Array.from(gBrowser.tabs).filter(tab => {
        if (tab.closing || !tab.visible || tab.hasAttribute("zen-empty-tab")) {
          return false;
        }
        if (!showPending && tab.hasAttribute("pending")) {
          return false;
        }
        return true;
      });

      if (this.#tabList.length <= 1) {
        return;
      }

      if (sortByRecent) {
        this.#tabList.sort((a, b) => b.lastAccessed - a.lastAccessed);
        // A aba atual sempre fica na primeira posição.
        const selectedIndex = this.#tabList.indexOf(gBrowser.selectedTab);
        if (selectedIndex > 0) {
          this.#tabList.splice(selectedIndex, 1);
          this.#tabList.unshift(gBrowser.selectedTab);
        }
      }

      // Recaptura a aba atual para a miniatura refletir o conteúdo mais recente.
      this.#removeThumbnail(gBrowser.selectedTab.linkedPanel);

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
      this.#layout = this.#computeLayout();

      // Captura com o dobro da largura do card para ficar nítido em telas retina.
      const thumbnailWidth = Math.round(
        clamp(this.#layout.cardWidth * 2, 400, 900)
      );
      const thumbnailHeight = Math.round(
        thumbnailWidth / this.#layout.aspectRatio
      );

      await Promise.all(
        this.#tabList.map(tab =>
          this.#captureThumbnail(tab, thumbnailWidth, thumbnailHeight).catch(
            err => console.warn("[ctrl-tab-previews] falha ao capturar:", err)
          )
        )
      );

      // O usuário pode ter soltado o Ctrl durante a captura.
      if (!this.#isOpen) {
        return;
      }

      this.#build();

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
        requestAnimationFrame(() => {
          if (!this.#isOpen) {
            return;
          }
          try {
            lazy.PanelMultiView.openPopup(
              this.panel,
              document.documentElement,
              {
                position: "overlap",
                triggerEvent: null,
                x: centerX,
                y: centerY,
              }
            ).catch(err =>
              console.error("[ctrl-tab-previews] falha ao abrir o painel:", err)
            );
          } catch (err) {
            console.error("[ctrl-tab-previews] falha ao abrir o painel:", err);
            this.#close(false);
          }
        });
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
      this.panel.hidePopup();
    }

    async #captureThumbnail(tab, width, height) {
      const browser = tab.linkedBrowser;
      const tabId = tab.linkedPanel;

      if (
        tab.hasAttribute("pending") ||
        tab.closing ||
        this.#thumbnailCache.has(tabId) ||
        !browser
      ) {
        return;
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      await lazy.PageThumbs.captureToCanvas(browser, canvas, {
        fullViewport: true,
      });

      const blob = await new Promise(resolve =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!blob) {
        return;
      }

      this.#thumbnailCache.set(tabId, URL.createObjectURL(blob));
    }

    #removeThumbnail(tabId) {
      const url = this.#thumbnailCache.get(tabId);
      if (url) {
        URL.revokeObjectURL(url);
      }
      this.#thumbnailCache.delete(tabId);
    }

    #getIcon(tab) {
      const defaultFavicon = lazy.PlacesUtils.favicons.defaultFavicon.spec;
      const iconSrc = gBrowser.getIcon(tab) || defaultFavicon;
      if (iconSrc.startsWith("chrome://branding/content/")) {
        return "chrome://browser/skin/zen-icons/new-tab-image.svg";
      }
      return iconSrc;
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

        const thumbnailContainer = document.createElement("div");
        thumbnailContainer.className = "zen-ctrl-tab-panel-thumbnail";

        const icon = this.#getIcon(tab);
        const thumbnail = tab.hasAttribute("pending")
          ? null
          : this.#thumbnailCache.get(tab.linkedPanel);

        if (thumbnail) {
          const img = document.createElement("img");
          img.src = thumbnail;
          thumbnailContainer.appendChild(img);
        } else {
          card.classList.add("zen-ctrl-tab-panel-no-thumbnail");
          const placeholder = document.createElement("div");
          placeholder.className = "zen-ctrl-tab-panel-placeholder";
          const bigIcon = document.createElement("img");
          bigIcon.src = icon;
          const label = document.createElement("span");
          label.textContent = tab.label;
          placeholder.append(bigIcon, label);
          thumbnailContainer.appendChild(placeholder);
        }

        const badge = document.createElement("img");
        badge.className = "zen-ctrl-tab-panel-badge";
        badge.src = icon;
        thumbnailContainer.appendChild(badge);

        card.appendChild(thumbnailContainer);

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
        card.classList.toggle(
          "zen-ctrl-tab-panel-hidden",
          slot.opacity === 0
        );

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