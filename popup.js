// ===================================================================
// Popup UI イベントリスナー
// ===================================================================

// 1. 入力準備（一括コード選択）
document.getElementById('btn-prepare').addEventListener('click', () => {
  launchAssistant('PREPARE');
});

// 2. ３つとも入力補助
document.getElementById('btn-all').addEventListener('click', () => {
  launchAssistant('ALL');
});

// 3. 各個別設定ボタン
document.getElementById('btn-kanjo').addEventListener('click', () => {
  launchAssistant('KANJO');
});

document.getElementById('btn-zeikubun').addEventListener('click', () => {
  launchAssistant('ZEIKUBUN');
});

document.getElementById('btn-keitaibetsu').addEventListener('click', () => {
  launchAssistant('KEITAIBETSU');
});

/**
 * ルールJSONを読み込み、アクティブタブへスクリプトを注入する共通関数
 */
async function launchAssistant(mode) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  const files = {
    kanjo: 'rules_zaigen_to_kanjo.json',
    zeikubun: 'rules_kanjo_to_zeikubun.json',
    keitaibetsu: 'rules_kanjo_to_keitaibetsu.json'
  };

  try {
    const fetchRules = async (fileName) => {
      const res = await fetch(chrome.runtime.getURL(fileName));
      if (!res.ok) throw new Error(`${fileName} の読み込みに失敗しました`);
      const data = await res.json();
      return { fileName, rules: data.rules || [] };
    };

    // PREPAREモード以外は必要なルールを読み込む
    let rulesBundle = {};
    if (mode !== 'PREPARE') {
      rulesBundle = {
        kanjo: await fetchRules(files.kanjo),
        zeikubun: await fetchRules(files.zeikubun),
        keitaibetsu: await fetchRules(files.keitaibetsu)
      };

      // 判断ロジック専用ファイルを先にページへ注入（window.ConcurLogic を定義）
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: [
          'logic/common_logic.js',
          'logic/kanjo_logic.js',
          'logic/zeikubun_logic.js',
          'logic/keitaibetsu_logic.js'
        ]
      });
    }

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: injectedConcurAssistant,
      args: [mode, rulesBundle]
    });

    window.close();
  } catch (err) {
    alert("エラーが発生しました:\n" + err.message);
  }
}

// ===================================================================
// 画面側（DOMコンテキスト）で実行される統合メイン関数
// ===================================================================
async function injectedConcurAssistant(mode, rulesBundle) {
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const SKIP_VALUE = "__SKIP__";

  // --- ユーティリティ関数群 ---
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function getValueBySuffix(suffix) {
    const el = document.querySelector(`input[id$="${suffix}"], select[id$="${suffix}"], textarea[id$="${suffix}"]`);
    return el ? el.value.trim() : "";
  }

  function extractCode(text) {
    if (!text) return "";
    const match = String(text).match(/\(([^)]+)\)/);
    return match ? match[1].trim() : String(text).trim();
  }

  function findTargetElement(suffixes) {
    for (const suffix of suffixes) {
      const el = document.querySelector(`input[id$="${suffix}"], select[id$="${suffix}"], textarea[id$="${suffix}"], [name$="${suffix}"]`);
      if (el) return el;
    }
    return null;
  }

  // 対象フィールドの近くにある「コード(CODE)」ラジオボタンを選択
  async function selectCodeRadioForElement(el) {
    // 親コンテナを段階的に探す
    let current = el.parentElement;
    while (current && current !== document.body) {
      const radio = current.querySelector(`input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]`);
      if (radio) {
        if (!radio.checked) {
          radio.checked = true;
          radio.click();
          radio.dispatchEvent(new Event('change', { bubbles: true }));
          await sleep(150);
        }
        return true;
      }
      // テーブル行やフォームグループ単位を超えたら探索終了
      if (current.matches('tr, div.form-group, div.field')) break;
      current = current.parentElement;
    }
    return false;
  }

  // 入力準備モード処理
  if (mode === 'PREPARE') {
    const targetSuffixes = ["Custom12", "Custom13", "Custom14"];
    let updatedCount = 0;

    for (const suffix of targetSuffixes) {
      const inputEl = document.querySelector(`[id*="${suffix}"], [name*="${suffix}"]`);
      if (inputEl) {
        const changed = await selectCodeRadioForElement(inputEl);
        if (changed) updatedCount++;
      }
    }

    if (updatedCount === 0) {
      const allCodeRadios = document.querySelectorAll(`input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]`);
      for (const radio of allCodeRadios) {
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
    return new Promise((resolve) => {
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

      let html = `
        <h3 style="margin: 0 0 12px 0; font-size: 16px; border-bottom: 2px solid #0078d4; padding-bottom: 6px; color: #0078d4;">${escapeHtml(title)}</h3>
        <div style="font-size: 12px; background: #f3f3f3; padding: 8px 12px; border-radius: 4px; margin-bottom: 14px;">
          ${headerInfoHtml}
        </div>
        <p style="margin: 0 0 8px 0; font-size: 13px; font-weight: bold;">適用する項目を選択してください:</p>
        <div id="modal-candidate-list" style="overflow-y: auto; max-height: 250px; border: 1px solid #ddd; padding: 8px; border-radius: 4px; margin-bottom: 16px;">
      `;

      candidates.forEach((item, idx) => {
        const isChecked = idx === 0 ? "checked" : "";
        const isSkip = item.code === SKIP_VALUE;
        const codeDisp = (!isSkip && item.code) ? `(${escapeHtml(item.code)}) ` : "";
        const valAttr = escapeHtml(item.code || item.name);
        html += `
          <label style="display: flex; align-items: center; padding: 6px 8px; cursor: pointer; border-bottom: 1px solid #eee; font-size: 13px; ${isSkip ? 'color: #666;' : ''}">
            <input type="checkbox" name="assistant-choice" value="${valAttr}" ${isChecked} style="margin-right: 10px; transform: scale(1.2); cursor: pointer;">
            <span><strong>${codeDisp}</strong>${escapeHtml(item.name)}</span>
          </label>
        `;
      });

      html += `
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 10px;">
          <button id="modal-cancel-btn" style="padding: 6px 14px; border: 1px solid #ccc; background: #fff; border-radius: 4px; cursor: pointer; font-size: 13px;">キャンセル</button>
          <button id="modal-apply-btn" style="padding: 6px 16px; border: none; background: #0078d4; color: #fff; border-radius: 4px; cursor: pointer; font-size: 13px; font-weight: bold;">適用</button>
        </div>
      `;

      dialog.innerHTML = html;
      modal.appendChild(dialog);
      document.body.appendChild(modal);

      // 単一選択制御（ラジオボタン風挙動）
      const checkboxes = dialog.querySelectorAll('input[name="assistant-choice"]');
      checkboxes.forEach(cb => {
        cb.addEventListener('change', (e) => {
          if (e.target.checked) {
            checkboxes.forEach(other => { if (other !== e.target) other.checked = false; });
          }
        });
      });

      dialog.querySelector('#modal-cancel-btn').onclick = () => { modal.remove(); resolve(null); };
      dialog.querySelector('#modal-apply-btn').onclick = () => {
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

      const matchedItem = allItems.find(item => {
        if (item.offsetParent === null) return false;
        if (item.contains(el)) return false;
        const text = (item.textContent || "").trim();
        return text.startsWith(`(${code})`) || text.includes(`(${code})`);
      });

      if (matchedItem) {
        matchedItem.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        matchedItem.click();
        matchedItem.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        await sleep(150);
        return;
      }
    }

    // 見つからない場合のフォールバック（矢印キー＋Enter）
    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40, which: 40, bubbles: true }));
    await sleep(100);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    await sleep(150);
  }

  // フィールドへの自動入力処理（一括・個別共通）
  async function autoSetFieldValue(fieldSuffixes, code, jsonFileName, isRadioSelectRequired = true) {
    const el = findTargetElement(fieldSuffixes);
    if (!el) {
      alert(`【対象ファイル: ${jsonFileName}】\n対象フィールド（${fieldSuffixes.join(" / ")}）が見つかりませんでした。`);
      return false;
    }

    if (el.tagName.toLowerCase() === 'select') {
      const matchedOption = Array.from(el.options).find(opt => opt.value === code || opt.text.includes(code));
      if (matchedOption) {
        el.value = matchedOption.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      } else {
        alert(`【対象ファイル: ${jsonFileName}】\nドロップダウン内にコード「${code}」が見つかりませんでした。`);
        return false;
      }
    }

    if (isRadioSelectRequired) {
      await selectCodeRadioForElement(el);
    }

    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;

    el.focus();
    el.click();
    await sleep(100);

    nativeSetter.call(el, "");
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(50);

    let currentVal = "";
    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      const keyCode = char.charCodeAt(0);
      currentVal += char;

      nativeSetter.call(el, currentVal);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: char, keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keypress', { key: char, keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: char, keyCode, which: keyCode, bubbles: true }));

      await sleep(50);
    }

    await confirmSuggestionCandidate(el, code);
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // --- 各ステップの選択ロジック ---
  // ※ 判定ロジック本体は logic/*.js (window.ConcurLogic) に分離済み。
  //    ここではモーダル表示・DOM値取得などの周辺処理のみを担う。
  async function promptKanjoSelection(stepPrefix = "") {
    const info = rulesBundle.kanjo;
    const rawOrg3 = getValueBySuffix("OrgUnit3Name");
    const rawOrg4 = getValueBySuffix("OrgUnit4Name");

    if (!rawOrg3 || !rawOrg4) {
      alert(`【対象ファイル: ${info.fileName}】\n画面の「財源」または「目的」が空です。\n\n取得値:\n・財源: ${rawOrg3 || "(空)"}\n・目的: ${rawOrg4 || "(空)"}`);
      return null;
    }

    const org3Code = extractCode(rawOrg3);
    const org4Code = extractCode(rawOrg4);

    // 判断ロジックを外部ファイルに委譲
    const candidates = window.ConcurLogic.judgeKanjo(info.rules, org3Code, org4Code);

    if (candidates.length === 0) {
      alert(`【対象ファイル: ${info.fileName}】\n合致する勘定科目のルールが見つかりませんでした。\n\n財源コード: ${org3Code}\n目的コード: ${org4Code}`);
      return null;
    }

    const header = `<div><strong>【財源】</strong> ${escapeHtml(rawOrg3)}</div><div style="margin-top: 4px;"><strong>【目的】</strong> ${escapeHtml(rawOrg4)}</div>`;
    const selectedCode = await showCheckboxModal(`${stepPrefix}勘定科目の選択`, header, candidates);
    if (!selectedCode) return null;

    const selectedObj = candidates.find(c => (c.code || c.name) === selectedCode);
    const display = selectedObj
      ? (selectedObj.code ? `(${selectedObj.code}) ${selectedObj.name}` : selectedObj.name)
      : selectedCode;

    return { code: selectedCode, display };
  }

  async function promptZeikubunSelection(accountDisplay, stepPrefix = "") {
    const info = rulesBundle.zeikubun;
    const accountCode = extractCode(accountDisplay);

    // 判断ロジックを外部ファイルに委譲
    const candidates = window.ConcurLogic.judgeZeikubun(info.rules, accountCode);

    if (candidates.length === 0) {
      alert(`【対象ファイル: ${info.fileName}】\n合致する税区分のルールが見つかりませんでした。\n\n対象勘定科目: ${accountDisplay}\n抽出コード: ${accountCode}`);
      return null;
    }

    const header = `<div><strong>【勘定科目】</strong> ${escapeHtml(accountDisplay)}</div>`;
    return await showCheckboxModal(`${stepPrefix}税区分の選択`, header, candidates);
  }

  async function promptKeitaibetsuSelection(accountDisplay, stepPrefix = "") {
    const info = rulesBundle.keitaibetsu;
    const accountCode = extractCode(accountDisplay);

    // 判断ロジックを外部ファイルに委譲
    const candidates = window.ConcurLogic.judgeKeitaibetsu(info.rules, accountCode);
    candidates.push({ code: SKIP_VALUE, name: "入力しない" });

    const header = `<div><strong>【勘定科目】</strong> ${escapeHtml(accountDisplay)}</div>`;
    return await showCheckboxModal(`${stepPrefix}形態別科目の選択`, header, candidates);
  }

  // =================================================================
  // モード別実行フロー
  // =================================================================
  if (mode === 'ALL') {
    const kanjoRes = await promptKanjoSelection("① ");
    if (!kanjoRes) return;

    const zeiCode = await promptZeikubunSelection(kanjoRes.display, "② ");
    if (!zeiCode) return;

    const keitaiCode = await promptKeitaibetsuSelection(kanjoRes.display, "③ ");
    if (!keitaiCode) return;

    // 順番に自動入力
    const ok1 = await autoSetFieldValue(["Custom12Name"], kanjoRes.code, rulesBundle.kanjo.fileName, true);
    if (!ok1) return;

    await sleep(800);

    const ok2 = await autoSetFieldValue(["Custom13Name", "TaxCode", "TaxCodeName", "Tax"], zeiCode, rulesBundle.zeikubun.fileName, true);
    if (!ok2) return;

    if (keitaiCode === SKIP_VALUE) return;

    await sleep(800);
    await autoSetFieldValue(["Custom14Name"], keitaiCode, rulesBundle.keitaibetsu.fileName, true);

  } else if (mode === 'KANJO') {
    const kanjoRes = await promptKanjoSelection();
    if (kanjoRes) {
      await autoSetFieldValue(["Custom12Name"], kanjoRes.code, rulesBundle.kanjo.fileName, true);
    }

  } else if (mode === 'ZEIKUBUN') {
    const rawAccount = getValueBySuffix("Custom12Name");
    if (!rawAccount) {
      alert(`【対象ファイル: ${rulesBundle.zeikubun.fileName}】\n画面の「勘定科目（Custom12Name）」が空です。`);
      return;
    }
    const zeiCode = await promptZeikubunSelection(rawAccount);
    if (zeiCode) {
      await autoSetFieldValue(["Custom13Name", "TaxCode", "TaxCodeName", "Tax"], zeiCode, rulesBundle.zeikubun.fileName, true);
    }

  } else if (mode === 'KEITAIBETSU') {
    const rawAccount = getValueBySuffix("Custom12Name");
    if (!rawAccount) {
      alert(`【対象ファイル: ${rulesBundle.keitaibetsu.fileName}】\n画面の「勘定科目（Custom12Name）」が空です。`);
      return;
    }
    const keitaiCode = await promptKeitaibetsuSelection(rawAccount);
    if (keitaiCode && keitaiCode !== SKIP_VALUE) {
      await autoSetFieldValue(["Custom14Name"], keitaiCode, rulesBundle.keitaibetsu.fileName, true);
    }
  }
}