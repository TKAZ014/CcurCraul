// ==========================================
// dom-utils.js - DOM操作・イベント発火・待機処理
// ==========================================
window.RyohiApp = window.RyohiApp || {};

(() => {
  const { CONFIG } = window.RyohiApp.config;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }
    if (el.closest(".x-hide-display, .x-hide-offsets, [style*='display: none'], [style*='display:none']")) {
      return false;
    }
    if (el.offsetWidth > 0 && el.offsetHeight > 0) return true;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.left >= 0;
  }

  function simulateExtClick(element, actionType = "click") {
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;

    const events =
      actionType === "dblclick"
        ? ["mouseover", "mousedown", "mouseup", "click", "mousedown", "mouseup", "click", "dblclick"]
        : ["mouseover", "mousedown", "mouseup", "click"];

    events.forEach((eventType) => {
      element.dispatchEvent(
        new MouseEvent(eventType, {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX,
          clientY,
          button: 0,
          detail: eventType === "dblclick" ? 2 : 1,
        })
      );
    });
  }

  async function waitForCondition(checkFn, timeoutMs = CONFIG.timeoutMs, intervalMs = 200) {
    const startTime = Date.now();
    while (Date.now() - startTime < timeoutMs) {
      if (checkFn()) {
        return true;
      }
      await sleep(intervalMs);
    }
    return false;
  }

  function findBackToListLink() {
    const el = document.querySelector(CONFIG.backLinkSelector);
    return isElementVisible(el) ? el : null;
  }

  function isReportDetailScreen() {
    return Boolean(findBackToListLink());
  }

  function getTabInfoByKeywords(keywords) {
    const spans = Array.from(
      document.querySelectorAll("ul.x-tab-strip li em > span > span, .x-tab-strip-text")
    ).filter((el) => isElementVisible(el));

    const textSpan =
      spans.find((el) => keywords.some((kw) => el.textContent.trim() === kw)) ||
      spans.find((el) => keywords.some((kw) => el.textContent.trim().includes(kw)));

    if (!textSpan) return null;

    const tabLi = textSpan.closest("li");
    const tabAnchor = textSpan.closest("a");
    const tabEm = textSpan.closest("em");
    const isActive = tabLi ? tabLi.classList.contains("x-tab-strip-active") : false;

    return { textSpan, tabEm, tabAnchor, tabLi, isActive };
  }

  function clickTabStrong(tabInfo) {
    if (!tabInfo) return;
    const targets = [tabInfo.tabAnchor, tabInfo.tabEm, tabInfo.textSpan, tabInfo.tabLi].filter(Boolean);
    targets.forEach((el) => simulateExtClick(el, "click"));
    if (tabInfo.tabAnchor && typeof tabInfo.tabAnchor.click === "function") {
      tabInfo.tabAnchor.click();
    }
    if (tabInfo.textSpan && typeof tabInfo.textSpan.click === "function") {
      tabInfo.textSpan.click();
    }
  }

  function findButtonById(id) {
    const el = document.getElementById(id);
    return isElementVisible(el) ? el : null;
  }

  function isButtonDisabled(tableEl) {
    if (!tableEl) return true;
    return tableEl.classList.contains("x-item-disabled");
  }

  function getInnerClickableButton(tableEl) {
    if (!tableEl) return null;
    return tableEl.querySelector("button");
  }

  function findVisibleModalButtonByText(keywords) {
    const buttons = Array.from(document.querySelectorAll("table.x-btn button.x-btn-text")).filter((btn) =>
      isElementVisible(btn)
    );
    return buttons.find((btn) => keywords.some((kw) => btn.textContent.trim() === kw)) || null;
  }

  if (!window.RyohiApp.__nativeDialogListenerAttached) {
    window.RyohiApp.__nativeDialogListenerAttached = true;
    window.RyohiApp.suppressedNativeDialogs = window.RyohiApp.suppressedNativeDialogs || [];

    document.addEventListener("ryohiapp:native-alert-suppressed", (e) => {
      window.RyohiApp.suppressedNativeDialogs.push({ type: "alert", ...e.detail });
    });
    document.addEventListener("ryohiapp:native-confirm-suppressed", (e) => {
      window.RyohiApp.suppressedNativeDialogs.push({ type: "confirm", ...e.detail });
    });
  }

  function getNewSuppressedNativeDialogs(sinceIndex) {
    const list = window.RyohiApp.suppressedNativeDialogs || [];
    return list.slice(sinceIndex);
  }

  function getSuppressedNativeDialogCount() {
    return (window.RyohiApp.suppressedNativeDialogs || []).length;
  }

  // class名でページングボタンのコンテナ(x-btnのtable)を取得する。
  // idは毎回変わるが、固定クラスを持つため、クラス名セレクタで直接取得する。
  function findPagingButtonByClass(buttonClass) {
    const btn = document.querySelector(`button.${buttonClass}`);
    if (!btn) return null;
    const container = btn.closest("table.x-btn");
    return { button: btn, container: container || btn };
  }

  // ページング情報テキスト(例:「5000 件中 1 - 10 を表示」)を取得する。
  function getPagingInfoText() {
    const el = document.getElementById("ext-comp-1255");
    if (el && isElementVisible(el)) return el.textContent.trim();

    const candidates = Array.from(document.querySelectorAll(".xtb-text")).filter((e) => isElementVisible(e));
    const matched = candidates.find((e) => /件中/.test(e.textContent));
    return matched ? matched.textContent.trim() : "";
  }

  // ★追加: 要素が「タブを閉じる(×)」ボタン自身、またはその内部にある場合はtrueを返す。
  // ExtJSのタブ<li>内には閉じるボタン(a.x-tab-strip-close)と本体(a.x-tab-right)の
  // 2つの<a>タグが存在し、DOM順では閉じるボタンが先にあるため、
  // querySelector("a")だけで取得すると誤ってこちらを拾ってしまう危険がある。
  function isCloseTabAnchor(el) {
    if (!el) return false;
    if (el.classList && el.classList.contains("x-tab-strip-close")) return true;
    return Boolean(el.closest && el.closest(".x-tab-strip-close"));
  }

  // ★追加: タブの<li>要素から、安全にクリック対象(閉じるボタンではない<a>)を取得する。
  //   1. a.x-tab-right があればそれを使う(通常ケース)
  //   2. 無い場合でも、closeボタンでない<a>要素を探して使う(フォールバックの安全化)
  //   3. <a>要素が1つも無い場合のみ、最終手段として<li>自体を返す
  function getSafeTabClickTarget(tabLi) {
    if (!tabLi) return null;
    const rightAnchor = tabLi.querySelector("a.x-tab-right");
    if (rightAnchor && !isCloseTabAnchor(rightAnchor)) return rightAnchor;

    const allAnchors = Array.from(tabLi.querySelectorAll("a"));
    const safeAnchor = allAnchors.find((a) => !isCloseTabAnchor(a));
    if (safeAnchor) return safeAnchor;

    return tabLi;
  }

  // ★追加: ExtJSの読み込み中マスクが表示されているか判定する。
  // 行クリック直後などにAjax応答が返る前に次の操作をしてしまうと、
  // タブパネルの再構築処理と競合し「経費精算」タブの消失につながっていると推測されるため、
  // 「次に進んでよいか」の判断材料として使う。
  function isLoadingMaskVisible() {
    const masks = Array.from(
      document.querySelectorAll(".ext-el-mask, .x-mask, .ext-el-mask-msg, .x-mask-msg")
    );
    return masks.some((m) => isElementVisible(m));
  }

  async function waitForLoadingMaskToClear(timeoutMs = 4000, intervalMs = 150) {
    return waitForCondition(() => !isLoadingMaskVisible(), timeoutMs, intervalMs);
  }

  // ★追加: scrollIntoViewの"smooth"はアニメーションで非同期に完了するため、
  // 直後にgetBoundingClientRect()で座標を取得するとズレた(スクロール前の)座標を
  // 取得してしまい、クリックが意図した要素からズレる危険がある。
  // "auto"(即時)でスクロールし、レイアウト確定のための短い待機を入れることで、
  // クリック座標のズレを防ぐ。
  async function scrollIntoViewAndSettle(element, options = { block: "center" }) {
    if (!element) return;
    element.scrollIntoView({ behavior: "auto", block: options.block || "center" });
    await sleep(150);
  }

  window.RyohiApp.dom = {
    sleep,
    isElementVisible,
    simulateExtClick,
    waitForCondition,
    findBackToListLink,
    isReportDetailScreen,
    getTabInfoByKeywords,
    clickTabStrong,
    findButtonById,
    isButtonDisabled,
    getInnerClickableButton,
    findVisibleModalButtonByText,
    getNewSuppressedNativeDialogs,
    getSuppressedNativeDialogCount,
    findPagingButtonByClass,
    getPagingInfoText,
    isCloseTabAnchor,          // ★追加
    getSafeTabClickTarget,     // ★追加
    isLoadingMaskVisible, 
    waitForLoadingMaskToClear,
    scrollIntoViewAndSettle,
  };
})();