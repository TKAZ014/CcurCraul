// ===================================================================
// 共通コア処理
// popup.js（ポップアップ）と background.js（キーボードショートカット）
// の両方から読み込まれます。
// ===================================================================

const RULE_FILES = {
  himoku: 'rules/rules_himoku.json',
  kamoku: 'rules/rules_kamoku.json',
  fukazei: 'rules/rules_fukazei.json',
  zeireigai: 'rules/rules_zeireigai.json',
  kazei: 'rules/rules_kazei.json'
};

async function fetchRuleArray(fileName) {
  const res = await fetch(chrome.runtime.getURL(fileName));
  if (!res.ok) throw new Error(fileName + ' の読み込みに失敗しました');
  const data = await res.json();
  return { fileName: fileName, rules: Array.isArray(data) ? data : (data.rules || []) };
}

async function runAssistant(mode) {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || !tab.id) return;

  let rulesBundle = {};

  if (mode !== 'PREPARE') {
    rulesBundle = {
      himoku: await fetchRuleArray(RULE_FILES.himoku),
      kamoku: await fetchRuleArray(RULE_FILES.kamoku),
      fukazei: await fetchRuleArray(RULE_FILES.fukazei),
      zeireigai: await fetchRuleArray(RULE_FILES.zeireigai),
      kazei: await fetchRuleArray(RULE_FILES.kazei)
    };

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: [
        'config.js',
        'logic/common_logic.js',
        'logic/himoku_logic.js',
        'logic/kamoku_logic.js',
        'logic/fukazei_logic.js',
        'logic/zeireigai_logic.js',
        'logic/kazei_logic.js'
      ]
    });
  }

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: injectedConcurAssistant,
    args: [mode, rulesBundle]
  });
}

// ===================================================================
// 画面側（DOMコンテキスト）で実行される統合メイン関数
// ===================================================================
async function injectedConcurAssistant(mode, rulesBundle) {
  const sleep = function (ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  };
  const SKIP_VALUE = "__SKIP__";

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function getValueBySuffix(suffix) {
    const el = document.querySelector('input[id$="' + suffix + '"], select[id$="' + suffix + '"], textarea[id$="' + suffix + '"]');
    return el ? el.value.trim() : "";
  }

  function isElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findTargetElement(suffixes) {
    for (let s = 0; s < suffixes.length; s++) {
      const suffix = suffixes[s];
      const selector = 'input[id$="' + suffix + '"], select[id$="' + suffix + '"], textarea[id$="' + suffix + '"], [name$="' + suffix + '"]';
      const candidates = Array.from(document.querySelectorAll(selector));
      const visibleEl = candidates.find(function (el) { return isElementVisible(el); });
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
          radio.dispatchEvent(new Event('change', { bubbles: true }));
          await sleep(150);
        }
        return true;
      }
      if (current.matches('tr, div.form-group, div.field')) break;
      current = current.parentElement;
    }
    return false;
  }

  // 入力準備モード処理
  if (mode === 'PREPARE') {
    const targetSuffixes = ["Custom12", "Custom13", "Custom14"];
    let updatedCount = 0;

    for (let i = 0; i < targetSuffixes.length; i++) {
      const suffix = targetSuffixes[i];
      const inputEl = document.querySelector('[id*="' + suffix + '"], [name*="' + suffix + '"]');
      if (inputEl) {
        const changed = await selectCodeRadioForElement(inputEl);
        if (changed) updatedCount++;
      }
    }

    if (updatedCount === 0) {
      const allCodeRadios = document.querySelectorAll('input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]');
      for (let i = 0; i < allCodeRadios.length; i++) {
        const radio = allCodeRadios[i];
        if (!radio.checked && radio.offsetParent !== null) {
          radio.checked = true;
          radio.click();
          radio.dispatchEvent(new Event('change', { bubbles: true }));
          updatedCount++;
          await sleep(100);
        }
      }
    }

    if (updatedCount === 0) {
      alert("対象のコード選択ラジオボタンが見つからないか、既にすべて「コード」が選択されています。");
    }
    return;
  }

  // モーダル表示関数
  function showCheckboxModal(title, headerInfoHtml, candidates) {
    return new Promise(function (resolve) {
      const existingModal = document.getElementById("concur-assistant-modal");
      if (existingModal) existingModal.remove();

      const modal = document.createElement("div");
      modal.id = "concur-assistant-modal";
      Object.assign(modal.style, {
        position: "fixed", top: "0", left: "0", width: "100vw", height: "100vh",
        backgroundColor: "rgba(0, 0, 0, 0.5)", zIndex: "999999",
        display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "sans-serif"
      });

      const dialog = document.createElement("div");
      Object.assign(dialog.style, {
        backgroundColor: "#ffffff", padding: "20px 24px", borderRadius: "8px",
        boxShadow: "0 4px 16px rgba(0,0,0,0.2)", maxWidth: "520px", width: "90%",
        maxHeight: "80vh", display: "flex", flexDirection: "column", color: "#333333"
      });

      let html = ''
        + '<h3 style="margin: 0 0 12px 0; font-size: 16px; border-bottom: 2px solid #0078d4; padding-bottom: 6px; color: #0078d4;">' + escapeHtml(title) + '</h3>'
        + '<div style="font-size: 12px; background: #f3f3f3; padding: 8px 12px; border-radius: 4px; margin-bottom: 14px;">'
        + headerInfoHtml
        + '</div>'
        + '<p style="margin: 0 0 8px 0; font-size: 13px; font-weight: bold;">適用する項目を選択してください:</p>'
        + '<div id="modal-candidate-list" style="overflow-y: auto; max-height: 250px; border: 1px solid #ddd; padding: 8px; border-radius: 4px; margin-bottom: 16px;">';

      candidates.forEach(function (item, idx) {
        const isChecked = idx === 0 ? "checked" : "";
        const isSkip = item.code === SKIP_VALUE;
        const codeDisp = (!isSkip && item.code) ? ('(' + escapeHtml(item.code) + ') ') : "";
        const valAttr = escapeHtml(item.code || item.name);
        html += ''
          + '<label style="display: flex; align-items: center; padding: 6px 8px; cursor: pointer; border-bottom: 1px solid #eee; font-size: 13px; ' + (isSkip ? 'color: #666;' : '') + '">'
          + '<input type="checkbox" name="assistant-choice" value="' + valAttr + '" ' + isChecked + ' style="margin-right: 10px; transform: scale(1.2); cursor: pointer;">'
          + '<span><strong>' + codeDisp + '</strong>' + escapeHtml(item.name) + '</span>'
          + '</label>';
      });

      html += ''
        + '</div>'
        + '<div style="display: flex; justify-content: flex-end; gap: 10px;">'
        + '<button id="modal-cancel-btn" style="padding: 6px 14px; border: 1px solid #ccc; background: #fff; border-radius: 4px; cursor: pointer; font-size: 13px;">キャンセル</button>'
        + '<button id="modal-apply-btn" style="padding: 6px 16px; border: none; background: #0078d4; color: #fff; border-radius: 4px; cursor: pointer; font-size: 13px; font-weight: bold;">適用</button>'
        + '</div>';

      dialog.innerHTML = html;
      modal.appendChild(dialog);
      document.body.appendChild(modal);

      const checkboxes = dialog.querySelectorAll('input[name="assistant-choice"]');
      checkboxes.forEach(function (cb) {
        cb.addEventListener('change', function (e) {
          if (e.target.checked) {
            checkboxes.forEach(function (other) {
              if (other !== e.target) other.checked = false;
            });
          }
        });
      });

      dialog.querySelector('#modal-cancel-btn').onclick = function () {
        modal.remove();
        resolve(null);
      };
      dialog.querySelector('#modal-apply-btn').onclick = function () {
        const selected = dialog.querySelector('input[name="assistant-choice"]:checked');
        modal.remove();
        resolve(selected ? selected.value : null);
      };
    });
  }

  // サジェスト候補の確定処理
  async function confirmSuggestionCandidate(el, code) {
    for (let attempt = 0; attempt < 20; attempt++) {
      await sleep(100);

      const allItems = Array.from(document.querySelectorAll(
        'li, [role="option"], .x-boundlist-item, .ui-menu-item, div[class*="item"], div[class*="option"], tr'
      ));

      const matchedItem = allItems.find(function (item) {
        if (item.offsetParent === null) return false;
        if (item.contains(el)) return false;
        const text = (item.textContent || "").trim();

        if (text.indexOf('(' + code + ')') !== -1) return true;

        const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const pattern = new RegExp('^' + escaped + '(?=[^0-9]|$)');
        return pattern.test(text);
      });

      if (matchedItem) {
        matchedItem.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        matchedItem.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        matchedItem.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        matchedItem.click();
        await sleep(200);
        return;
      }
    }

    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40, which: 40, bubbles: true }));
    await sleep(100);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    await sleep(150);
  }

  function isValueConfirmed(el, code) {
    const currentValue = (el.value || "").trim();
    if (!currentValue) return false;

    if (currentValue.indexOf('(' + code + ')') !== -1) return true;

    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp('^' + escaped + '(?=[^0-9]|$)');
    return pattern.test(currentValue);
  }

  async function typeAndConfirmOnce(el, code, isFirstAttempt) {
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;

    // 1回目の試行は、Concur側のウィジェット初期化(サジェスト機能の準備)を
    // 確実に待つため、固定で長めの待機時間を取る。
    if (isFirstAttempt) {
      await sleep(1000);
    } else {
      await sleep(400);
    }

    el.focus();
    el.click();
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await sleep(isFirstAttempt ? 500 : 300);

    el.dispatchEvent(new CompositionEvent('compositionend', { data: '', bubbles: true }));
    await sleep(30);

    nativeSetter.call(el, "");
    el.dispatchEvent(new Event('input', { bubbles: true }));

    // "HASVAT"(税区分)を含む要素は、サジェスト機能の初期化が遅い傾向があるため
    // 追加で待機時間を取る
    if (el.id && el.id.indexOf("HASVAT") !== -1) {
      await sleep(600);
    } else {
      await sleep(80);
    }

    let currentVal = "";
    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      const keyCode = char.charCodeAt(0);
      currentVal += char;

      el.dispatchEvent(new KeyboardEvent('keydown', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));

      el.dispatchEvent(new CompositionEvent('compositionstart', { data: char, bubbles: true }));
      el.dispatchEvent(new CompositionEvent('compositionupdate', { data: char, bubbles: true }));
      nativeSetter.call(el, currentVal);
      el.dispatchEvent(new CompositionEvent('compositionend', { data: char, bubbles: true }));

      el.dispatchEvent(new KeyboardEvent('keypress', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));

      await sleep(100);
    }

    // 最後の文字入力後、サジェスト候補が描画されるまで少し余裕を持たせる
    await sleep(250);

    await confirmSuggestionCandidate(el, code);
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(400);
  }

  async function autoSetFieldValue(fieldSuffixes, code, jsonFileName, isRadioSelectRequired) {
    if (isRadioSelectRequired === undefined) isRadioSelectRequired = true;

    const el = findTargetElement(fieldSuffixes);
    if (!el) {
      alert('【対象ファイル: ' + jsonFileName + '】\n対象フィールド（' + fieldSuffixes.join(" / ") + '）が見つかりませんでした。');
      return false;
    }

    if (el.tagName.toLowerCase() === 'select') {
      const matchedOption = Array.from(el.options).find(function (opt) {
        return opt.value === code || opt.text.indexOf(code) !== -1;
      });
      if (matchedOption) {
        el.value = matchedOption.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      } else {
        alert('【対象ファイル: ' + jsonFileName + '】\nドロップダウン内にコード「' + code + '」が見つかりませんでした。');
        return false;
      }
    }

    if (isRadioSelectRequired) {
      await selectCodeRadioForElement(el);
    }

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
      for (let checkCount = 0; checkCount < 4; checkCount++) {
        if (isValueConfirmed(targetEl, code)) {
          confirmed = true;
          break;
        }
        await sleep(200);
      }

      if (confirmed) {
        return true;
      }

      await sleep(300);
    }

    const debugEl = findTargetElement(fieldSuffixes);
    const debugInfo = debugEl
      ? ('要素ID: ' + (debugEl.id || "(idなし)") + ' / タグ: ' + debugEl.tagName + ' / 現在値: "' + (debugEl.value || "") + '"')
      : "対象要素が見つかりません";

    alert('【対象ファイル: ' + jsonFileName + '】\nコード「' + code + '」の入力確定に失敗しました（' + MAX_ATTEMPTS + '回試行）。\n手動で入力し直してください。\n\n[デバッグ情報]\n' + debugInfo);
    return false;
  }

  async function clearFieldValue(fieldSuffixes, jsonFileName) {
    const el = findTargetElement(fieldSuffixes);
    if (!el) {
      return true;
    }

    if (el.tagName.toLowerCase() === 'select') {
      el.value = "";
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;

    el.focus();
    el.click();
    await sleep(100);

    nativeSetter.call(el, "");
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(50);
    el.dispatchEvent(new Event('change', { bubbles: true }));

    el.blur();
    await sleep(100);

    return true;
  }

  function normalizeLabelText(str) {
    return (str || "")
      .replace(/[*＊:：?？]/g, "")
      .replace(/※.*$/, "")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .replace(/[\s\u00A0]+/g, " ")
      .trim();
  }

  function extractDisplayValue(el) {
    if (!el) return "";
    const tag = el.tagName;

    if (tag === "SELECT") {
      const opt = el.options[el.selectedIndex];
      return (opt ? opt.text.trim() : "") || el.value || "";
    }
    if (tag === "INPUT" || tag === "TEXTAREA") {
      if ((el.type || "").toLowerCase() === "hidden") return "";
      return el.value ? el.value.trim() : "";
    }

    const innerControl = el.querySelector("input:not([type='hidden']), textarea, select");
    if (innerControl) {
      const v = extractDisplayValue(innerControl);
      if (v) return v;
    }

    return (el.textContent || "").replace(/[\s\u00A0]+/g, " ").trim();
  }

  function getValueByLabel(labelKeywords) {
    const keywords = Array.isArray(labelKeywords) ? labelKeywords : [labelKeywords];

    const labelCells = Array.from(document.querySelectorAll('[id$="_label_cell"], label'));

    function resolveAndExtract(lbl) {
      const baseId = lbl.getAttribute("for") || (lbl.id || "").replace(/_label_cell$/, "");
      if (!baseId) return "";

      let targetEl = document.getElementById(baseId + "_txtDiv");
      if (targetEl) {
        const val = extractDisplayValue(targetEl);
        if (val) return val;
      }

      const directEl = document.getElementById(baseId);
      if (directEl && !(directEl.tagName === "INPUT" && (directEl.type || "").toLowerCase() === "hidden")) {
        const val = extractDisplayValue(directEl);
        if (val) return val;
      }

      const nameEl = document.getElementById(baseId + "Name");
      if (nameEl) {
        const val = extractDisplayValue(nameEl);
        if (val) return val;
      }

      const cellEl = document.getElementById(baseId + "_cell");
      if (cellEl && isElementVisible(cellEl)) {
        const val = extractDisplayValue(cellEl);
        if (val) return val;
      }

      if (directEl) {
        const val = extractDisplayValue(directEl) || (directEl.value || "").trim();
        if (val) return val;
      }

      return "";
    }

    for (let i = 0; i < labelCells.length; i++) {
      const lbl = labelCells[i];
      if (!isElementVisible(lbl)) continue;
      const text = normalizeLabelText(lbl.textContent);
      if (keywords.some(function (kw) { return text === kw; })) {
        const val = resolveAndExtract(lbl);
        if (val) return val;
      }
    }

    for (let i = 0; i < labelCells.length; i++) {
      const lbl = labelCells[i];
      if (!isElementVisible(lbl)) continue;
      const text = normalizeLabelText(lbl.textContent);
      if (keywords.some(function (kw) { return text.indexOf(kw) !== -1; })) {
        const val = resolveAndExtract(lbl);
        if (val) return val;
      }
    }

    return "";
  }

  // =================================================================
  // モード別実行フロー（ALLモードのみ）
  // =================================================================
  if (mode !== 'ALL') return;

  const NO_TAX_CODE = "91";

  const expenseTypeRaw = getValueByLabel(["経費タイプ"]);
  const himokuDaibunrui = window.ConcurLogic.judgeHimoku(rulesBundle.himoku.rules, expenseTypeRaw);

  if (himokuDaibunrui !== "旅費") {
    return;
  }

  const org3Raw = getValueByLabel(["財源"]);
  const custom9Raw = getValueByLabel(["国内/国外", "国内／国外"]);
  const org4Raw = getValueByLabel(["目的"]);
  const orgUnit2Raw = getValueByLabel(["所管"]);

  const kamokuRows = window.ConcurLogic.findKamokuRows(rulesBundle.kamoku.rules, org3Raw, custom9Raw, org4Raw);
  const kanjoCandidates = window.ConcurLogic.extractKanjoCandidates(kamokuRows);

  if (kanjoCandidates.length === 0) {
    alert('【対象ファイル: ' + rulesBundle.kamoku.fileName + '】\n合致する勘定科目のルールが見つかりませんでした。\n\n財源: ' + (org3Raw || "(空)") + '\n国内/国外: ' + (custom9Raw || "(空)") + '\n目的: ' + (org4Raw || "(空)"));
    return;
  }

  let kanjoCode;
  let kanjoDisplay;

  if (kanjoCandidates.length === 1) {
    kanjoCode = kanjoCandidates[0].code;
    kanjoDisplay = kanjoCandidates[0].name;
  } else {
    const narrowed = window.ConcurLogic.narrowKanjoCandidatesByDefault(kanjoCandidates);
    if (narrowed.length === 1) {
      kanjoCode = narrowed[0].code;
      kanjoDisplay = narrowed[0].name;
    } else {
      const header = '<div><strong>【財源】</strong> ' + escapeHtml(org3Raw) + '</div><div><strong>【国内/国外】</strong> ' + escapeHtml(custom9Raw) + '</div><div><strong>【目的】</strong> ' + escapeHtml(org4Raw) + '</div>';
      const selected = await showCheckboxModal("① 勘定科目の選択", header, narrowed);
      if (!selected) return;
      const obj = narrowed.find(function (c) { return (c.code || c.name) === selected; });
      kanjoCode = obj.code;
      kanjoDisplay = obj.name;
    }
  }

  const keitaiResult = window.ConcurLogic.extractKeitaibetsuCandidates(kamokuRows, kanjoCode);
  let keitaiCode = null;

  if (keitaiResult.candidates.length === 0) {
    keitaiCode = null;
  } else if (keitaiResult.candidates.length === 1 && !keitaiResult.hasEmptyRow) {
    keitaiCode = keitaiResult.candidates[0].code;
  } else {
    const popupCandidates = keitaiResult.candidates.concat([{ code: SKIP_VALUE, name: "入力しない" }]);
    const header = '<div><strong>【勘定科目】</strong> ' + escapeHtml(kanjoDisplay) + '</div>';
    const selected = await showCheckboxModal("② 形態別科目の選択", header, popupCandidates);
    if (!selected) return;
    keitaiCode = selected;
  }

  let taishoKubun = (window.ConcurConfig && window.ConcurConfig["対象者区分"]) || "";
  if (!taishoKubun) {
    const candidates = [
      { code: "", name: "教職員等" },
      { code: "", name: "学生・学外者" }
    ];
    const selected = await showCheckboxModal("③ 対象者区分の選択", "", candidates);
    if (!selected) return;
    taishoKubun = selected;
  }

  let zeiCode = null;

  const isFukazei = window.ConcurLogic.judgeFukazei(rulesBundle.fukazei.rules, org3Raw, custom9Raw);
  if (isFukazei) {
    zeiCode = NO_TAX_CODE;
  } else {
    const zeireigaiRows = window.ConcurLogic.findZeireigaiRows(rulesBundle.zeireigai.rules, orgUnit2Raw, org4Raw);
    const zeireigaiCandidates = window.ConcurLogic.extractZeiCandidates(zeireigaiRows, taishoKubun);

    if (zeireigaiCandidates.length === 1) {
      zeiCode = zeireigaiCandidates[0].code;
    } else if (zeireigaiCandidates.length > 1) {
      const header = '<div><strong>【所管】</strong> ' + escapeHtml(orgUnit2Raw) + '</div><div><strong>【目的】</strong> ' + escapeHtml(org4Raw) + '</div>';
      const selected = await showCheckboxModal("④ 税区分の選択", header, zeireigaiCandidates);
      if (!selected) return;
      zeiCode = selected;
    } else {
      const kazeiRows = window.ConcurLogic.findKazeiRows(rulesBundle.kazei.rules, org3Raw, org4Raw);
      const kazeiCandidates = window.ConcurLogic.extractZeiCandidates(kazeiRows, taishoKubun);

      if (kazeiCandidates.length === 1) {
        zeiCode = kazeiCandidates[0].code;
      } else if (kazeiCandidates.length > 1) {
        const header = '<div><strong>【財源】</strong> ' + escapeHtml(org3Raw) + '</div><div><strong>【目的】</strong> ' + escapeHtml(org4Raw) + '</div>';
        const selected = await showCheckboxModal("④ 税区分の選択", header, kazeiCandidates);
        if (!selected) return;
        zeiCode = selected;
      } else {
        alert('税区分の候補が見つかりませんでした。\n\n財源: ' + (org3Raw || "(空)") + '\n所管: ' + (orgUnit2Raw || "(空)") + '\n目的: ' + (org4Raw || "(空)") + '\n対象者区分: ' + taishoKubun);
        return;
      }
    }
  }

  const ok1 = await autoSetFieldValue(["Custom12Name"], kanjoCode, rulesBundle.kamoku.fileName, true);
  if (!ok1) return;

  await sleep(800);

  const ok2 = await autoSetFieldValue(["Custom13Name", "TaxCode", "TaxCodeName", "Tax"], zeiCode, "税区分判定結果", true);
  if (!ok2) return;

  await sleep(800);

  if (keitaiCode === null || keitaiCode === SKIP_VALUE) {
    await clearFieldValue(["Custom14Name"], rulesBundle.kamoku.fileName);
  } else {
    await autoSetFieldValue(["Custom14Name"], keitaiCode, rulesBundle.kamoku.fileName, true);
  }
}