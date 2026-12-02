// --- 入力準備（一括コード選択） ---
document.getElementById('btn-prepare').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: prepareRadioButtons
    });
    window.close();
  } catch (err) {
    alert("エラーが発生しました: " + err.message);
  }
});

// --- ３つとも入力補助（最初に3つ連続で選択ポップアップ → 後から順番に自動入力＆確定） ---
document.getElementById('btn-all').addEventListener('click', async () => {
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
      const data = await res.json();
      return { fileName, rules: data.rules || [] };
    };

    const rulesBundle = {
      kanjo: await fetchRules(files.kanjo),
      zeikubun: await fetchRules(files.zeikubun),
      keitaibetsu: await fetchRules(files.keitaibetsu)
    };

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: runAllWithPreSelection,
      args: [rulesBundle]
    });

    window.close();
  } catch (err) {
    alert("エラーが発生しました: " + err.message);
  }
});

// --- 各自動判定・設定ボタン ---
document.getElementById('btn-kanjo').addEventListener('click', () => {
  executeTask('rules_zaigen_to_kanjo.json', 'KANJO');
});

document.getElementById('btn-zeikubun').addEventListener('click', () => {
  executeTask('rules_kanjo_to_zeikubun.json', 'ZEIKUBUN');
});

document.getElementById('btn-keitaibetsu').addEventListener('click', () => {
  executeTask('rules_kanjo_to_keitaibetsu.json', 'KEITAIBETSU');
});

async function executeTask(jsonFileName, mode) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  try {
    const rulesUrl = chrome.runtime.getURL(jsonFileName);
    const response = await fetch(rulesUrl);
    const data = await response.json();
    const rules = data.rules || [];

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: runAssistantByMode,
      args: [rules, mode, jsonFileName]
    });

    window.close();
  } catch (err) {
    alert(`【対象ファイル: ${jsonFileName}】\nエラーが発生しました: ${err.message}`);
  }
}

// -------------------------------------------------------------------
// 画面側（DOMコンテキスト）：入力準備（ラジオボタンを一括でコード切り替え）
// -------------------------------------------------------------------
async function prepareRadioButtons() {
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const targetSuffixes = ["Custom12", "Custom13", "Custom14"];
  let updatedCount = 0;

  for (const suffix of targetSuffixes) {
    const inputEl = document.querySelector(`[id*="${suffix}"], [name*="${suffix}"]`);
    if (inputEl) {
      const container = inputEl.closest('td, div.form-group, div.field, tr, div') || document;
      const codeRadio = container.querySelector(`input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]`);

      if (codeRadio && !codeRadio.checked) {
        codeRadio.checked = true;
        codeRadio.click();
        codeRadio.dispatchEvent(new Event('change', { bubbles: true }));
        updatedCount++;
        await sleep(100);
      }
    }
  }

  if (updatedCount === 0) {
    const allCodeRadios = document.querySelectorAll(`input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]`);
    allCodeRadios.forEach(radio => {
      if (!radio.checked) {
        radio.checked = true;
        radio.click();
        radio.dispatchEvent(new Event('change', { bubbles: true }));
        updatedCount++;
      }
    });
  }

  if (updatedCount === 0) {
    alert("対象のコード選択ラジオボタンが見つからないか、既にすべて「コード」が選択されています。");
  }
}

// -------------------------------------------------------------------
// 画面側（DOMコンテキスト）：３つとも入力補助（事前一括選択 → 順次入力＆候補確定）
// -------------------------------------------------------------------
async function runAllWithPreSelection(rulesBundle) {
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const SKIP_VALUE = "__SKIP__";

  function getValueBySuffix(suffix) {
    const el = document.querySelector(`input[id$="${suffix}"], select[id$="${suffix}"], textarea[id$="${suffix}"]`);
    return el ? el.value.trim() : "";
  }

  function extractCode(text) {
    if (!text) return "";
    const match = String(text).match(/\(([^)]+)\)/);
    return match ? match[1].trim() : String(text).trim();
  }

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
        <h3 style="margin: 0 0 12px 0; font-size: 16px; border-bottom: 2px solid #0078d4; padding-bottom: 6px; color: #0078d4;">${title}</h3>
        <div style="font-size: 12px; background: #f3f3f3; padding: 8px 12px; border-radius: 4px; margin-bottom: 14px;">
          ${headerInfoHtml}
        </div>
        <p style="margin: 0 0 8px 0; font-size: 13px; font-weight: bold;">適用する項目を選択してください:</p>
        <div id="modal-candidate-list" style="overflow-y: auto; max-height: 250px; border: 1px solid #ddd; padding: 8px; border-radius: 4px; margin-bottom: 16px;">
      `;

      candidates.forEach((item, idx) => {
        const isChecked = idx === 0 ? "checked" : "";
        const isSkip = item.code === SKIP_VALUE;
        const codeDisp = (!isSkip && item.code) ? `(${item.code}) ` : "";
        html += `
          <label style="display: flex; align-items: center; padding: 6px 8px; cursor: pointer; border-bottom: 1px solid #eee; font-size: 13px; ${isSkip ? 'color: #666;' : ''}">
            <input type="checkbox" name="assistant-choice" value="${item.code || item.name}" ${isChecked} style="margin-right: 10px; transform: scale(1.2); cursor: pointer;">
            <span><strong>${codeDisp}</strong>${item.name}</span>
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

  function findTargetElement(suffixes) {
    for (const suffix of suffixes) {
      const el = document.querySelector(`input[id$="${suffix}"], select[id$="${suffix}"], textarea[id$="${suffix}"], [name$="${suffix}"]`);
      if (el) return el;
    }
    return null;
  }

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

    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40, which: 40, bubbles: true }));
    await sleep(100);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    await sleep(150);
  }

  async function autoSetFieldValue(fieldSuffixes, code, jsonFileName, isRadioSelectRequired = true) {
    const el = findTargetElement(fieldSuffixes);
    if (!el) {
      alert(`【対象ファイル: ${jsonFileName}】\n対象フィールド（${fieldSuffixes.join(" / ")}）が見つかりませんでした。`);
      return false;
    }

    if (el.tagName.toLowerCase() === 'select') {
      let matchedOption = Array.from(el.options).find(opt => opt.value === code || opt.text.includes(code));
      if (matchedOption) {
        el.value = matchedOption.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      } else {
        alert(`【対象ファイル: ${jsonFileName}】\nドロップダウン内にコード「${code}」が見つかりませんでした。`);
        return false;
      }
    }

    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;

    el.focus();
    el.click();
    await sleep(150);

    if (isRadioSelectRequired) {
      const container = el.closest('td, div.form-group, div.field, tr, div') || document;
      const visibleRadios = Array.from(document.querySelectorAll(`input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]`))
        .filter(r => r.offsetParent !== null);
      const codeRadio = visibleRadios[0] ||
                        container.querySelector(`input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]`) ||
                        document.querySelector(`input[id*="CODE"], input[value="CODE"]`);

      if (codeRadio && !codeRadio.checked) {
        codeRadio.checked = true;
        codeRadio.click();
        codeRadio.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(150);
      }
    }

    el.focus();
    nativeSetter.call(el, "");
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(50);

    el.focus();
    let currentVal = "";

    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      const keyCode = char.charCodeAt(0);
      currentVal += char;

      nativeSetter.call(el, currentVal);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keypress', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));

      await sleep(50);
    }

    await confirmSuggestionCandidate(el, code);

    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function buildCandidates(matchedRules) {
    const candidates = [];
    matchedRules.forEach(rule => {
      (rule.targets || []).forEach(t => {
        const codeVal = String(t.code || "").trim();
        const textVal = String(t.displayText || t.name || "").trim();
        if (codeVal !== "" || textVal !== "") {
          const uniqueKey = codeVal || textVal;
          if (!candidates.some(c => (c.code || c.name) === uniqueKey)) {
            candidates.push({ code: codeVal, name: textVal || codeVal });
          }
        }
      });
    });
    return candidates;
  }

  // =================================================================
  // 1. ポップアップ選択（① 勘定科目）
  // =================================================================
  const kanjoInfo = rulesBundle.kanjo;
  if (!kanjoInfo.rules || kanjoInfo.rules.length === 0) {
    alert(`【対象ファイル: ${kanjoInfo.fileName}】\n該当するルールファイルが空か、読み込めませんでした。`);
    return;
  }

  const rawOrg3 = getValueBySuffix("OrgUnit3Name");
  const rawOrg4 = getValueBySuffix("OrgUnit4Name");
  if (!rawOrg3 || !rawOrg4) {
    alert(`【対象ファイル: ${kanjoInfo.fileName}】\n画面の「財源」または「目的」が空です。\n\n取得値:\n・財源: ${rawOrg3 || "(空)"}\n・目的: ${rawOrg4 || "(空)"}`);
    return;
  }

  const org3Code = extractCode(rawOrg3);
  const org4Code = extractCode(rawOrg4);

  const matchedKanjo = kanjoInfo.rules.filter(r => {
    const cond = r.conditions || {};
    return org3Code !== "" && org4Code !== "" &&
      String(cond.OrgUnit3Code || "").trim() === org3Code &&
      String(cond.OrgUnit4Code || "").trim() === org4Code;
  });

  if (matchedKanjo.length === 0) {
    alert(`【対象ファイル: ${kanjoInfo.fileName}】\n合致する勘定科目のルールが見つかりませんでした。\n\n財源コード: ${org3Code}\n目的コード: ${org4Code}`);
    return;
  }

  const kanjoCandidates = buildCandidates(matchedKanjo);
  const kanjoHeader = `<div><strong>【財源】</strong> ${rawOrg3}</div><div style="margin-top: 4px;"><strong>【目的】</strong> ${rawOrg4}</div>`;
  const selectedKanjoCode = await showCheckboxModal("① 勘定科目の選択", kanjoHeader, kanjoCandidates);
  if (!selectedKanjoCode) return;

  const selectedKanjoObj = kanjoCandidates.find(c => (c.code || c.name) === selectedKanjoCode);
  const selectedKanjoDisplay = selectedKanjoObj
    ? (selectedKanjoObj.code ? `(${selectedKanjoObj.code}) ${selectedKanjoObj.name}` : selectedKanjoObj.name)
    : selectedKanjoCode;

  // =================================================================
  // 2. ポップアップ選択（② 税区分）※①で選択した勘定科目コードを使用
  // =================================================================
  const zeiInfo = rulesBundle.zeikubun;
  if (!zeiInfo.rules || zeiInfo.rules.length === 0) {
    alert(`【対象ファイル: ${zeiInfo.fileName}】\n該当するルールファイルが空か、読み込めませんでした。`);
    return;
  }

  const accountCode = extractCode(selectedKanjoCode);
  const matchedZei = zeiInfo.rules.filter(r => {
    const cond = r.conditions || {};
    return accountCode !== "" && String(cond.Custom12Code || "").trim() === accountCode;
  });

  if (matchedZei.length === 0) {
    alert(`【対象ファイル: ${zeiInfo.fileName}】\n合致する税区分のルールが見つかりませんでした。\n\n選択勘定科目: ${selectedKanjoDisplay}\n抽出コード: ${accountCode}`);
    return;
  }

  const zeiCandidates = buildCandidates(matchedZei);
  if (zeiCandidates.length === 0) {
    alert(`【対象ファイル: ${zeiInfo.fileName}】\nルールにはマッチしましたが、税区分データの候補が存在しません。`);
    return;
  }

  const zeiHeader = `<div><strong>【選択済み勘定科目】</strong> ${selectedKanjoDisplay}</div>`;
  const selectedZeiCode = await showCheckboxModal("② 税区分の選択", zeiHeader, zeiCandidates);
  if (!selectedZeiCode) return;

  // =================================================================
  // 3. ポップアップ選択（③ 形態別科目）※①で選択した勘定科目コードを使用 + 「入力しない」追加
  // =================================================================
  const keitaiInfo = rulesBundle.keitaibetsu;
  if (!keitaiInfo.rules || keitaiInfo.rules.length === 0) {
    alert(`【対象ファイル: ${keitaiInfo.fileName}】\n該当するルールファイルが空か、読み込めませんでした。`);
    return;
  }

  const matchedKeitai = keitaiInfo.rules.filter(r => {
    const cond = r.conditions || {};
    return accountCode !== "" && String(cond.Custom12Code || "").trim() === accountCode;
  });

  const keitaiCandidates = buildCandidates(matchedKeitai);
  // 「入力しない」選択肢を追加
  keitaiCandidates.push({ code: SKIP_VALUE, name: "入力しない" });

  const keitaiHeader = `<div><strong>【選択済み勘定科目】</strong> ${selectedKanjoDisplay}</div>`;
  const selectedKeitaiCode = await showCheckboxModal("③ 形態別科目の選択", keitaiHeader, keitaiCandidates);
  if (!selectedKeitaiCode) return;

  // =================================================================
  // 4. 選択完了後、テキストボックスへ順番に自動入力＆確定（間に1秒待機）
  // =================================================================
  const ok1 = await autoSetFieldValue(["Custom12Name"], selectedKanjoCode, kanjoInfo.fileName, true);
  if (!ok1) return;

  await sleep(1000);

  const ok2 = await autoSetFieldValue(["Custom13Name", "TaxCode", "TaxCodeName", "Tax"], selectedZeiCode, zeiInfo.fileName, true);
  if (!ok2) return;

  // 「入力しない」が選択された場合は形態別科目の入力フローをスキップ
  if (selectedKeitaiCode === SKIP_VALUE) return;

  await sleep(1000);

  await autoSetFieldValue(["Custom14Name"], selectedKeitaiCode, keitaiInfo.fileName, true);
}

// -------------------------------------------------------------------
// 画面側（DOMコンテキスト）：各自動判定・自動入力処理（個別ボタン用）
// -------------------------------------------------------------------
async function runAssistantByMode(rules, mode, jsonFileName) {
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const SKIP_VALUE = "__SKIP__";

  if (!rules || rules.length === 0) {
    alert(`【対象ファイル: ${jsonFileName}】\n該当するルールファイルが空か、読み込めませんでした。`);
    return;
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
        <h3 style="margin: 0 0 12px 0; font-size: 16px; border-bottom: 2px solid #0078d4; padding-bottom: 6px; color: #0078d4;">${title}</h3>
        <div style="font-size: 12px; background: #f3f3f3; padding: 8px 12px; border-radius: 4px; margin-bottom: 14px;">
          ${headerInfoHtml}
        </div>
        <p style="margin: 0 0 8px 0; font-size: 13px; font-weight: bold;">適用する項目を選択してください:</p>
        <div id="modal-candidate-list" style="overflow-y: auto; max-height: 250px; border: 1px solid #ddd; padding: 8px; border-radius: 4px; margin-bottom: 16px;">
      `;

      candidates.forEach((item, idx) => {
        const isChecked = idx === 0 ? "checked" : "";
        const isSkip = item.code === SKIP_VALUE;
        const codeDisp = (!isSkip && item.code) ? `(${item.code}) ` : "";
        html += `
          <label style="display: flex; align-items: center; padding: 6px 8px; cursor: pointer; border-bottom: 1px solid #eee; font-size: 13px; ${isSkip ? 'color: #666;' : ''}">
            <input type="checkbox" name="assistant-choice" value="${item.code || item.name}" ${isChecked} style="margin-right: 10px; transform: scale(1.2); cursor: pointer;">
            <span><strong>${codeDisp}</strong>${item.name}</span>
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

  function findTargetElement(suffixes) {
    for (const suffix of suffixes) {
      const el = document.querySelector(`input[id$="${suffix}"], select[id$="${suffix}"], textarea[id$="${suffix}"], [name$="${suffix}"]`);
      if (el) return el;
    }
    return null;
  }

  async function autoSetFieldValue(fieldSuffixes, code, isRadioSelectRequired = true) {
    const el = findTargetElement(fieldSuffixes);
    if (!el) {
      alert(`【対象ファイル: ${jsonFileName}】\n対象フィールド（${fieldSuffixes.join(" / ")}）が見つかりませんでした。`);
      return;
    }

    if (el.tagName.toLowerCase() === 'select') {
      let matchedOption = Array.from(el.options).find(opt => opt.value === code || opt.text.includes(code));
      if (matchedOption) {
        el.value = matchedOption.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        alert(`【対象ファイル: ${jsonFileName}】\nドロップダウン内にコード「${code}」が見つかりませんでした。`);
      }
      return;
    }

    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;

    el.focus();
    el.click();
    el.select();
    await sleep(50);

    if (isRadioSelectRequired) {
      const container = el.closest('td, div.form-group, div.field, tr, div') || document;
      const codeRadio = container.querySelector(`input[type="radio"][value="CODE"], input[type="radio"][id*="CODE"]`) ||
                        document.querySelector(`input[id*="CODE"], input[value="CODE"]`);
      if (codeRadio && !codeRadio.checked) {
        codeRadio.checked = true;
        codeRadio.click();
        codeRadio.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(100);
      }
    }

    nativeSetter.call(el, "");
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(50);

    el.focus();
    let currentVal = "";

    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      const keyCode = char.charCodeAt(0);
      currentVal += char;

      nativeSetter.call(el, currentVal);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keypress', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: char, keyCode: keyCode, which: keyCode, bubbles: true }));

      await sleep(50);
    }

    await sleep(300);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // --- モード別制御処理 ---
  if (mode === 'KANJO') {
    const rawOrg3 = getValueBySuffix("OrgUnit3Name");
    const rawOrg4 = getValueBySuffix("OrgUnit4Name");

    if (!rawOrg3 || !rawOrg4) {
      alert(`【対象ファイル: ${jsonFileName}】\n画面の「財源」または「目的」が空です。\n\n取得値:\n・財源: ${rawOrg3 || "(空)"}\n・目的: ${rawOrg4 || "(空)"}`);
      return;
    }

    const org3Code = extractCode(rawOrg3);
    const org4Code = extractCode(rawOrg4);

    const matched = rules.filter(r => {
      const cond = r.conditions || {};
      const ruleOrg3Code = String(cond.OrgUnit3Code || "").trim();
      const ruleOrg4Code = String(cond.OrgUnit4Code || "").trim();
      return org3Code !== "" && org4Code !== "" && ruleOrg3Code === org3Code && ruleOrg4Code === org4Code;
    });

    if (matched.length === 0) {
      alert(`【対象ファイル: ${jsonFileName}】\n合致する勘定科目のルールが見つかりませんでした。\n\n財源コード: ${org3Code}\n目的コード: ${org4Code}`);
      return;
    }

    const candidates = [];
    matched.forEach(rule => {
      (rule.targets || []).forEach(t => {
        const codeVal = String(t.code || "").trim();
        const textVal = String(t.displayText || t.name || "").trim();
        if (codeVal !== "" || textVal !== "") {
          const uniqueKey = codeVal || textVal;
          if (!candidates.some(c => (c.code || c.name) === uniqueKey)) {
            candidates.push({ code: codeVal, name: textVal || codeVal });
          }
        }
      });
    });

    const headerHtml = `<div><strong>【財源】</strong> ${rawOrg3}</div><div style="margin-top: 4px;"><strong>【目的】</strong> ${rawOrg4}</div>`;
    const selectedCode = await showCheckboxModal("勘定科目の選択", headerHtml, candidates);
    if (selectedCode) {
      await autoSetFieldValue(["Custom12Name"], selectedCode, true);
    }

  } else if (mode === 'ZEIKUBUN') {
    const rawAccount = getValueBySuffix("Custom12Name");

    if (!rawAccount) {
      alert(`【対象ファイル: ${jsonFileName}】\n画面の「勘定科目（Custom12Name）」が空です。`);
      return;
    }

    const accountCode = extractCode(rawAccount);

    const matched = rules.filter(r => {
      const cond = r.conditions || {};
      const ruleCode = String(cond.Custom12Code || "").trim();
      return accountCode !== "" && ruleCode === accountCode;
    });

    if (matched.length === 0) {
      alert(`【対象ファイル: ${jsonFileName}】\n合致する税区分のルールが見つかりませんでした。\n\n画面取得値: ${rawAccount}\n抽出コード: ${accountCode}`);
      return;
    }

    const candidates = [];
    matched.forEach(rule => {
      (rule.targets || []).forEach(t => {
        const codeVal = String(t.code || "").trim();
        const textVal = String(t.displayText || t.name || "").trim();
        if (codeVal !== "" || textVal !== "") {
          const uniqueKey = codeVal || textVal;
          if (!candidates.some(c => (c.code || c.name) === uniqueKey)) {
            candidates.push({ code: codeVal, name: textVal || codeVal });
          }
        }
      });
    });

    if (candidates.length === 0) {
      alert(`【対象ファイル: ${jsonFileName}】\nルールにはマッチしましたが、税区分データの候補が存在しません。`);
      return;
    }

    const headerHtml = `<div><strong>【勘定科目】</strong> ${rawAccount}</div>`;
    const selectedCode = await showCheckboxModal("税区分の選択", headerHtml, candidates);
    if (selectedCode) {
      await autoSetFieldValue(["Custom13Name", "TaxCode", "TaxCodeName", "Tax"], selectedCode, true);
    }

  } else if (mode === 'KEITAIBETSU') {
    const rawAccount = getValueBySuffix("Custom12Name");

    if (!rawAccount) {
      alert(`【対象ファイル: ${jsonFileName}】\n画面の「勘定科目（Custom12Name）」が空です。`);
      return;
    }

    const accountCode = extractCode(rawAccount);

    const matched = rules.filter(r => {
      const cond = r.conditions || {};
      const ruleCode = String(cond.Custom12Code || "").trim();
      return accountCode !== "" && ruleCode === accountCode;
    });

    const candidates = [];
    matched.forEach(rule => {
      (rule.targets || []).forEach(t => {
        const codeVal = String(t.code || "").trim();
        const textVal = String(t.displayText || t.name || "").trim();
        if (codeVal !== "" || textVal !== "") {
          const uniqueKey = codeVal || textVal;
          if (!candidates.some(c => (c.code || c.name) === uniqueKey)) {
            candidates.push({ code: codeVal, name: textVal || codeVal });
          }
        }
      });
    });

    // 「入力しない」選択肢を追加
    candidates.push({ code: SKIP_VALUE, name: "入力しない" });

    const headerHtml = `<div><strong>【勘定科目】</strong> ${rawAccount}</div>`;
    const selectedCode = await showCheckboxModal("形態別科目の選択", headerHtml, candidates);
    if (selectedCode && selectedCode !== SKIP_VALUE) {
      await autoSetFieldValue(["Custom14Name"], selectedCode, true);
    }
  }
}