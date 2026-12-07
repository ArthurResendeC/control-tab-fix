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

  const CARD_WIDTH = 250;
  const CARD_HEIGHT = 220;
  const PANEL_PADDING = 16;
  const PANEL_HEIGHT = CARD_HEIGHT + PANEL_PADDING * 2;

  const CSS = `
    :root {
      --zen-ctrl-tab-panel-padding: ${PANEL_PADDING}px;
      --zen-ctrl-tab-panel-card-inner-padding: 12px;
      --zen-ctrl-tab-panel-card-width: ${CARD_WIDTH}px;
      --zen-ctrl-tab-panel-card-height: ${CARD_HEIGHT}px;
      --zen-ctrl-tab-panel-card-border-radius: 14px;
      --zen-ctrl-tab-panel-thumbnail-border-radius: 8px;
      --zen-ctrl-tab-panel-thumbnail-height: 156px;
      --zen-ctrl-tab-panel-info-height: 52px;
    }
    #zen-ctrl-tab-panel {
      --panel-padding: var(--zen-ctrl-tab-panel-padding);
      width: fit-content;
      height: fit-content;
    }
    #zen-ctrl-tab-panel .panel-viewcontainer,
    #zen-ctrl-tab-panel .panel-viewstack {
      display: flex;
      flex-direction: row;
      width: 100%;
    }
    #zen-ctrl-tab-panel-cards {
      display: flex;
      flex-direction: row;
      overflow: hidden;
      position: relative;
      box-sizing: border-box;
      flex-shrink: 0;
      height: var(--zen-ctrl-tab-panel-card-height);
    }
    .zen-ctrl-tab-panel-card {
      flex-shrink: 0;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      width: var(--zen-ctrl-tab-panel-card-width);
      height: var(--zen-ctrl-tab-panel-card-height);
      padding: var(--zen-ctrl-tab-panel-card-inner-padding) var(--zen-ctrl-tab-panel-card-inner-padding) 0;
      border-radius: var(--zen-ctrl-tab-panel-card-border-radius);
    }
    .zen-ctrl-tab-panel-card:hover {
      background: color-mix(in srgb, currentColor 5%, transparent);
    }
    .zen-ctrl-tab-panel-card.zen-ctrl-tab-panel-selected {
      background: var(--panel-background-color-dimmed, color-mix(in srgb, currentColor 12%, transparent));
    }
    .zen-ctrl-tab-panel-thumbnail {
      overflow: hidden;
      position: relative;
      box-sizing: border-box;
      width: 100%;
      height: var(--zen-ctrl-tab-panel-thumbnail-height);
      border-radius: var(--zen-ctrl-tab-panel-thumbnail-border-radius);
    }
    .zen-ctrl-tab-panel-no-thumbnail .zen-ctrl-tab-panel-thumbnail {
      outline: 1px solid var(--panel-separator-color, color-mix(in srgb, currentColor 20%, transparent));
      outline-offset: -1px;
    }
    .zen-ctrl-tab-panel-thumbnail img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center top;
    }
    .zen-ctrl-tab-panel-info {
      padding: 0 5px;
      display: flex;
      align-items: center;
      gap: 12px;
      height: var(--zen-ctrl-tab-panel-info-height);
      color: var(--zen-branding-bg-reverse, currentColor);
      -moz-text-fill-color: var(--zen-branding-bg-reverse, currentColor);
    }
    .zen-ctrl-tab-panel-favicon {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
      -moz-context-properties: fill;
      fill: currentColor;
    }
    .zen-ctrl-tab-panel-title {
      font-size: 16px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .zen-ctrl-tab-panel-pending .zen-ctrl-tab-panel-info {
      opacity: 0.7;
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
          <hbox id="zen-ctrl-tab-panel-cards" class="zen-ctrl-tab-panel-cards"/>
        </panelview>
      </panelmultiview>
    </panel>
  `;

  class ZenCtrlTabPreviews {
    #isOpen = false;
    #currentIndex = 0;
    #tabList = [];
    #thumbnailCache = new Map();
    #visibleCards = undefined;

    panel = null;
    cardsContainer = null;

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
      this.cardsContainer = document.getElementById("zen-ctrl-tab-panel-cards");
    }

    #handleKeyDown(event) {
      if (!getPref("enabled", true)) {
        return;
      }

      if (this.#isOpen && event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.#close(false);
        return;
      }

      if (!(event.ctrlKey && event.key === "Tab")) {
        return;
      }

      // Impede o Ctrl+Tab padrão (painel do Firefox ou troca direta de aba).
      event.preventDefault();
      event.stopImmediatePropagation();

      if (!this.#isOpen) {
        this.#open(event.shiftKey);
      } else if (event.shiftKey) {
        this.#navigateBackward();
      } else {
        this.#navigateForward();
      }
    }

    #handleKeyUp(event) {
      if (this.#isOpen && event.key === "Control") {
        this.#close();
      }
    }

    // Garante que o painel caiba em telas estreitas ou verticais.
    #getMaxCards() {
      const screenWidth = screen.width;
      const getPanelWidth = cards => CARD_WIDTH * cards + PANEL_PADDING * 2;
      if (screenWidth < getPanelWidth(4)) {
        return 3;
      } else if (screenWidth < getPanelWidth(5)) {
        return 4;
      }
      return 5;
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

      this.#visibleCards = Math.min(length, this.#getMaxCards());
      this.#isOpen = true;

      const tabboxRect = gBrowser.tabbox.getBoundingClientRect();
      const aspectRatio = tabboxRect.width / tabboxRect.height || 16 / 9;
      const thumbnailWidth = Math.round(
        Math.min(Math.max(aspectRatio * 500, 300), 700)
      );
      const thumbnailHeight = Math.round(thumbnailWidth / aspectRatio);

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

      this.#createTabCards();

      const scrollPosition =
        this.#getPageStartIndex(this.#currentIndex) * CARD_WIDTH;
      const panelWidth = CARD_WIDTH * this.#visibleCards + PANEL_PADDING * 2;
      const centerX = Math.max(0, (window.innerWidth - panelWidth) / 2);
      const centerY = (window.innerHeight - PANEL_HEIGHT) / 2;

      this.panel.addEventListener(
        "popupshowing",
        () => {
          this.cardsContainer.scrollLeft = scrollPosition;
        },
        { once: true }
      );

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
      this.#visibleCards = undefined;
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

    #createTabCards() {
      if (!this.cardsContainer) {
        return;
      }

      const defaultFavicon = lazy.PlacesUtils.favicons.defaultFavicon.spec;
      const newTabFavicon = "chrome://browser/skin/zen-icons/new-tab-image.svg";

      this.cardsContainer.replaceChildren();
      this.cardsContainer.style.width = `${CARD_WIDTH * this.#visibleCards}px`;

      this.#tabList.forEach((tab, index) => {
        const card = document.createElement("div");
        card.className = "zen-ctrl-tab-panel-card";

        const thumbnailContainer = document.createElement("div");
        thumbnailContainer.className = "zen-ctrl-tab-panel-thumbnail";

        const thumbnail = tab.hasAttribute("pending")
          ? null
          : this.#thumbnailCache.get(tab.linkedPanel);

        if (thumbnail) {
          const img = document.createElement("img");
          img.src = thumbnail;
          thumbnailContainer.appendChild(img);
        } else {
          card.classList.add("zen-ctrl-tab-panel-no-thumbnail");
        }
        card.appendChild(thumbnailContainer);

        const info = document.createElement("div");
        info.className = "zen-ctrl-tab-panel-info";

        const favicon = document.createElement("img");
        favicon.className = "zen-ctrl-tab-panel-favicon";
        let iconSrc = gBrowser.getIcon(tab) || defaultFavicon;
        if (iconSrc.startsWith("chrome://branding/content/")) {
          iconSrc = newTabFavicon;
        }
        favicon.src = iconSrc;
        info.appendChild(favicon);

        const title = document.createElement("div");
        title.className = "zen-ctrl-tab-panel-title";
        title.textContent = tab.label;
        info.appendChild(title);

        card.appendChild(info);

        if (tab.hasAttribute("pending")) {
          card.classList.add("zen-ctrl-tab-panel-pending");
        }
        if (index === this.#currentIndex) {
          card.classList.add("zen-ctrl-tab-panel-selected");
        }

        card.addEventListener("click", () => {
          this.#currentIndex = index;
          this.#close();
        });

        this.cardsContainer.appendChild(card);
      });
    }

    #updateSelection(previousIndex) {
      if (!this.cardsContainer?.children.length) {
        return;
      }

      this.cardsContainer.children[previousIndex]?.classList.remove(
        "zen-ctrl-tab-panel-selected"
      );
      this.cardsContainer.children[this.#currentIndex]?.classList.add(
        "zen-ctrl-tab-panel-selected"
      );

      this.cardsContainer.scrollTo({
        left: this.#getPageStartIndex(this.#currentIndex) * CARD_WIDTH,
        behavior: "smooth",
      });
    }

    #getPageStartIndex(currentCardIndex) {
      const total = this.#tabList.length;
      const maxVisible = this.#visibleCards;
      if (total <= maxVisible) {
        return 0;
      }
      const pageStart = Math.floor(currentCardIndex / maxVisible) * maxVisible;
      // Na última página, mostra sempre uma página cheia de cards.
      return pageStart + maxVisible > total ? total - maxVisible : pageStart;
    }

    #navigateForward() {
      const previous = this.#currentIndex;
      this.#currentIndex = (this.#currentIndex + 1) % this.#tabList.length;
      this.#updateSelection(previous);
    }

    #navigateBackward() {
      const previous = this.#currentIndex;
      this.#currentIndex =
        (this.#currentIndex - 1 + this.#tabList.length) % this.#tabList.length;
      this.#updateSelection(previous);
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