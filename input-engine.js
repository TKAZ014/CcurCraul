// ===================================================================
// input-engine.js
// 入力補助拡張(core.js)の入力系関数を移植。
// alert()で止めず、戻り値{success, message}でステータスを返す。
// 加えて「保存」ボタンのクリック処理(dryRun対応)を追加。
// ===================================================================
window.RyohiApp = window.RyohiApp || {};

(() => {
  const { sleep, isElementVisible, simulateExtClick, findButtonById, isButtonDisabled, getInnerClickableButton } =
    window.RyohiApp.dom;

  function findTargetElement(suffixes) {
    for (let s = 0; s < suffixes.length; s++) {
      const suffix = suffixes[s];
      const selector =
        'input[id$="' + suffix + '"], select[id$="' + suffix + '"], textarea[id$="' + suffix + '"], [name$="' + suffix + '"]';
      const candidates = Array.from(document.querySelectorAll(selector));
      const visibleEl = candidates.find((el) => isElementVisible(el));
      if (visibleEl) return visibleEl;
    }
    return null;
  }

  async function selectCodeRadioForElement(el) {
    let current = el.parentElement;
    while (current && current !== document.body) {
      const radio = current.querySelector('input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]');
      if (radio) {
        if (!radio.checked) {
          radio.checked = true;
          radio.click();
          radio.dispatchEvent(new Event("change", { bubbles: true }));
          await sleep(150);
        }
        return true;
      }
      if (current.matches("tr, div.form-group, div.field")) break;
      current = current.parentElement;
    }
    return false;
  }

  async function confirmSuggestionCandidate(el, code) {
    for (let attempt = 0; attempt < 20; attempt++) {
      await sleep(100);
      const allItems = Array.from(
        document.querySelectorAll(
          'li, [role="option"], .x-boundlist-item, .ui-menu-item, div[class*="item"], div[class*="option"], tr'
        )
      );
      const matchedItem = allItems.find((item) => {
        if (item.offsetParent === null) return false;
        if (item.contains(el)) return false;
        const text = (item.textContent || "").trim();
        if (text.indexOf("(" + code + ")") !== -1) return true;
        const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const pattern = new RegExp("^" + escaped + "(?=[^0-9]|$)");
        return pattern.test(text);
      });
      if (matchedItem) {
        matchedItem.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        matchedItem.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        matchedItem.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
        matchedItem.click();
        await sleep(200);
        return;
      }
    }
    el.focus();
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, which: 40, bubbles: true }));
    await sleep(100);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, which: 13, bubbles: true }));
    await sleep(150);
  }

  function isValueConfirmed(el, code) {
    const currentValue = (el.value || "").trim();
    if (!currentValue) return false;
    if (currentValue.indexOf("(" + code + ")") !== -1) return true;
    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp("^" + escaped + "(?=[^0-9]|$)");
    return pattern.test(currentValue);
  }

  async function typeAndConfirmOnce(el, code, isFirstAttempt) {
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;

    await sleep(isFirstAttempt ? 1000 : 400);

    el.focus();
    el.click();
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    await sleep(isFirstAttempt ? 500 : 300);

    el.dispatchEvent(new CompositionEvent("compositionend", { data: "", bubbles: true }));
    await sleep(30);

    nativeSetter.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));

    await sleep(el.id && el.id.indexOf("HASVAT") !== -1 ? 600 : 80);

    let currentVal = "";
    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      const keyCode = char.charCodeAt(0);
      currentVal += char;

      el.dispatchEvent(new KeyboardEvent("keydown", { key: char, keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new CompositionEvent("compositionstart", { data: char, bubbles: true }));
      el.dispatchEvent(new CompositionEvent("compositionupdate", { data: char, bubbles: true }));
      nativeSetter.call(el, currentVal);
      el.dispatchEvent(new CompositionEvent("compositionend", { data: char, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keypress", { key: char, keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keyup", { key: char, keyCode, which: keyCode, bubbles: true }));

      await sleep(100);
    }

    await sleep(250);
    await confirmSuggestionCandidate(el, code);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(400);
  }

  async function autoSetFieldValue(fieldSuffixes, code, isRadioSelectRequired = true) {
    const el = findTargetElement(fieldSuffixes);
    if (!el) {
      return { success: false, message: `対象フィールド未検出(${fieldSuffixes.join("/")})` };
    }

    if (el.tagName.toLowerCase() === "select") {
      const matchedOption = Array.from(el.options).find((opt) => opt.value === code || opt.text.indexOf(code) !== -1);
      if (matchedOption) {
        el.value = matchedOption.value;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return { success: true };
      }
      return { success: false, message: `ドロップダウン内にコード「${code}」が見つかりません` };
    }

    if (isRadioSelectRequired) await selectCodeRadioForElement(el);

    const MAX_ATTEMPTS = 3;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let targetEl = el;
      if (!document.body.contains(targetEl) || !isElementVisible(targetEl)) {
        targetEl = findTargetElement(fieldSuffixes);
        if (!targetEl) {
          await sleep(300);
          continue;
        }
      }

      await typeAndConfirmOnce(targetEl, code, attempt === 1);

      let confirmed = false;
      for (let c = 0; c < 4; c++) {
        if (isValueConfirmed(targetEl, code)) {
          confirmed = true;
          break;
        }
        await sleep(200);
      }

      if (confirmed) return { success: true };
      await sleep(300);
    }

    return { success: false, message: `コード「${code}」の入力確定に失敗(${MAX_ATTEMPTS}回試行)` };
  }

  async function clearFieldValue(fieldSuffixes) {
    const el = findTargetElement(fieldSuffixes);
    if (!el) return { success: true };

    if (el.tagName.toLowerCase() === "select") {
      el.value = "";
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { success: true };
    }

    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    el.focus();
    el.click();
    await sleep(100);
    nativeSetter.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(50);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
    await sleep(100);

    return { success: true };
  }

  // ★追加: 「保存」ボタン(#btnSaveExpense)をクリックする。dryRun=trueの場合は実際には押さずスキップする。
  async function clickSaveExpenseButton(dryRun) {
    if (dryRun) {
      return { success: true, skipped: true, message: "テストモード(dryRun)のため保存をスキップしました" };
    }

    const saveTable = findButtonById("btnSaveExpense");
    if (!saveTable) {
      return { success: false, skipped: false, message: "保存ボタン(#btnSaveExpense)が見つかりませんでした" };
    }

    if (isButtonDisabled(saveTable)) {
      return { success: false, skipped: false, message: "保存ボタンが無効化されています(x-item-disabled)" };
    }

    const innerBtn = getInnerClickableButton(saveTable) || saveTable;

    simulateExtClick(innerBtn, "click");
    if (typeof innerBtn.click === "function") innerBtn.click();

    // 保存処理の反映を待つ
    await sleep(1000);

    // 入力検証エラーが出ていないか確認
    const errorEls = Array.from(document.querySelectorAll(".cFieldError")).filter((el) => isElementVisible(el));
    if (errorEls.length > 0) {
      const errorTexts = errorEls.map((el) => el.textContent.trim()).filter(Boolean).join(" / ");
      return {
        success: false,
        skipped: false,
        message: `保存時に入力エラーが検出されました: ${errorTexts || "詳細不明"}`,
      };
    }

    await sleep(500);
    return { success: true, skipped: false, message: "保存ボタンをクリックしました" };
  }

  window.RyohiApp.inputEngine = {
    findTargetElement,
    autoSetFieldValue,
    clearFieldValue,
    clickSaveExpenseButton,
  };
})();