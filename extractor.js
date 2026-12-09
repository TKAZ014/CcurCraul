// ==========================================
// extractor.js - 一覧・ヘッダー・明細フォーム抽出
// ==========================================
window.RyohiApp = window.RyohiApp || {};

(() => {
  const { CONFIG, REQUIRED_REPORT_HEADER_FIELDS, FALLBACK_FIELD_LABELS } = window.RyohiApp.config;
  const {
    sleep,
    isElementVisible,
    simulateExtClick,
    waitForCondition,
    findBackToListLink,
    isReportDetailScreen,
    getTabInfoByKeywords,
    clickTabStrong,
    findVisibleModalButtonByText,
    findPagingButtonByClass,
    getPagingInfoText,
  } = window.RyohiApp.dom;

  function getVisibleReportRows() {
    if (isReportDetailScreen()) return [];
    return Array.from(document.querySelectorAll(".x-grid3-row")).filter(
      (row) => isElementVisible(row) && row.querySelector(".x-grid3-cell-inner")
    );
  }

  function getReportGridColumnMap() {
    const headerTables = Array.from(document.querySelectorAll(".x-grid3-header table")).filter(
      (tbl) => isElementVisible(tbl)
    );
    const targetHeaderTable = headerTables[0] || document.querySelector(".x-grid3-header");
    if (!targetHeaderTable) return {};

    const headerCells = Array.from(targetHeaderTable.querySelectorAll("td.x-grid3-hd"));
    const colMap = {};

    headerCells.forEach((td, index) => {
      const inner = td.querySelector(".x-grid3-hd-inner") || td;
      const text = inner.textContent.replace(/[\s\u00A0]+/g, " ").trim();
      if (text) {
        colMap[text] = index;
      }
    });

    console.log("【Concur旅費入力補助バッチ】検出した一覧ヘッダー列マップ:", colMap);
    return colMap;
  }

  function getCellValueByHeader(row, colMap, headerKeywords) {
    const keywords = Array.isArray(headerKeywords) ? headerKeywords : [headerKeywords];
    const matchedHeader = Object.keys(colMap).find((h) =>
      keywords.some((kw) => h.includes(kw))
    );
    if (!matchedHeader) return "";

    const colIndex = colMap[matchedHeader];
    const cells = row.querySelectorAll("td.x-grid3-col");
    const targetCell = cells[colIndex];
    if (!targetCell) return "";

    return targetCell.innerText.replace(/[\s\u00A0]+/g, " ").trim();
  }

  function extractListRowData(row, colMap) {
    return {
      "レポート番号": getCellValueByHeader(row, colMap, ["レポート番号"]),
      "提出日": getCellValueByHeader(row, colMap, ["提出日"]),
      "従業員名": getCellValueByHeader(row, colMap, ["従業員名"]),
      "承認ステータス": getCellValueByHeader(row, colMap, ["承認ステータス"]),
      "レポート総計": getCellValueByHeader(row, colMap, ["レポート総計"]),
      "支払ステータス": getCellValueByHeader(row, colMap, ["支払ステータス"]),
      "カスタム 07-職員番号・旅行者・相手先": getCellValueByHeader(row, colMap, ["カスタム 07", "カスタム07"]),
      "カスタム 06-職務の区分": getCellValueByHeader(row, colMap, ["カスタム 06", "カスタム06", "職務の区分"]),
      "組織単位3-財源": getCellValueByHeader(row, colMap, ["組織単位3", "組織単位 3"]),
      "用務初日": getCellValueByHeader(row, colMap, ["用務初日"]),
      "用務最終日": getCellValueByHeader(row, colMap, ["用務最終日"]),
      "出張の目的": getCellValueByHeader(row, colMap, ["出張の目的"]),
      "目的の用務": getCellValueByHeader(row, colMap, ["目的の用務"]),
      "出張地域(国内)": getCellValueByHeader(row, colMap, ["出張地域(国内)", "出張地域（国内）"]),
      "出張地域(外国)": getCellValueByHeader(row, colMap, ["出張地域(外国)", "出張地域（外国）"]),
      "用務先名称(住所)": getCellValueByHeader(row, colMap, ["用務先名称(住所)", "用務先名称（住所）", "用務先名称"]),
    };
  }

  function normalizeLabel(str) {
    return (str || "")
      .replace(/[*＊:：?？]/g, "")
      .replace(/※.*$/, "")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .replace(/[\s\u00A0]+/g, " ")
      .trim();
  }

  function extractCleanLabelText(labelEl) {
    if (!labelEl) return "";
    const clone = labelEl.cloneNode(true);
    clone
      .querySelectorAll(".cFieldError, .x-form-invalid-icon, .cnqr-label-link, [id$='_label_cell_link'], .x-tip, .qtip")
      .forEach((n) => n.remove());
    return normalizeLabel(clone.textContent || labelEl.textContent || "");
  }

  function extractElementValue(el) {
    if (!el) return "";
    const tag = el.tagName;
    if (tag === "SELECT") {
      return el.options[el.selectedIndex]?.text?.trim() || el.value || "";
    }
    if (tag === "INPUT" || tag === "TEXTAREA") {
      const type = (el.type || "").toLowerCase();
      if (type === "checkbox" || type === "radio") {
        return el.checked ? "はい" : "いいえ";
      }
      if (el.value && el.value.trim() !== "") {
        return el.value.trim();
      }
      const parentCell = el.closest('[id$="_cell"]');
      if (parentCell) {
        const cellText = (parentCell.textContent || "").replace(/[\s\u00A0]+/g, " ").trim();
        if (cellText) return cellText;
      }
      return "";
    }
    const innerControl = el.querySelector("input:not([type='hidden']), textarea, select");
    if (innerControl) {
      const ctrlVal = extractElementValue(innerControl);
      if (ctrlVal) return ctrlVal;
    }
    const innerTextDiv = el.querySelector(".formTextDiv, [id$='_txtDiv']");
    if (innerTextDiv) {
      return (innerTextDiv.textContent || "").replace(/[\s\u00A0]+/g, " ").trim();
    }
    return (el.textContent || "").replace(/[\s\u00A0]+/g, " ").trim();
  }

  function isHiddenInput(el) {
    return el && el.tagName === "INPUT" && (el.type || "").toLowerCase() === "hidden";
  }

  function getValueElementFromDatarow(dr) {
    if (!dr) return null;
    const baseId = dr.id ? dr.id.replace(/_datarow$/, "") : "";
    if (baseId) {
      const txtDiv = document.getElementById(`${baseId}_txtDiv`);
      if (txtDiv) return txtDiv;
      const directEl = document.getElementById(baseId);
      if (directEl && !isHiddenInput(directEl)) return directEl;
    }
    return (
      dr.querySelector(".formTextDiv, [id$='_txtDiv']") ||
      dr.querySelector('input:not([type="hidden"]), textarea, select') ||
      dr.querySelector('[id$="_cell"]')
    );
  }

  function resolveTargetValueElement(baseId) {
    if (!baseId) return null;
    const txtDivEl = document.getElementById(`${baseId}_txtDiv`);
    if (txtDivEl) return txtDivEl;
    const directEl = document.getElementById(baseId);
    if (directEl && !isHiddenInput(directEl)) return directEl;
    const cellEl = document.getElementById(`${baseId}_cell`);
    if (cellEl) return cellEl;
    return null;
  }

  function findInputLabelText(el) {
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const labelTexts = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id))
        .filter(Boolean)
        .map((lbl) => extractCleanLabelText(lbl))
        .filter(Boolean);
      if (labelTexts.length > 0) return labelTexts.join(" ");
    }

    if (el.id) {
      const baseId = el.id.replace(/(_txtDiv|_cell)$/, "");
      const explicitLabel = document.querySelector(`label[for="${CSS.escape(baseId)}"]`);
      if (explicitLabel && extractCleanLabelText(explicitLabel)) {
        return extractCleanLabelText(explicitLabel);
      }

      const labelCellById = document.getElementById(`${baseId}_label_cell`);
      if (labelCellById && extractCleanLabelText(labelCellById)) {
        return extractCleanLabelText(labelCellById);
      }
    }

    const datarow = el.closest('[id$="_datarow"], .divcell');
    if (datarow) {
      const drLabel = datarow.querySelector('[id$="_label_cell"], label, .x-form-item-label');
      if (drLabel && drLabel !== el && extractCleanLabelText(drLabel)) {
        return extractCleanLabelText(drLabel);
      }
    }

    const ariaLabel = el.getAttribute("aria-label") || el.getAttribute("title");
    if (normalizeLabel(ariaLabel)) return normalizeLabel(ariaLabel);

    const formItem = el.closest(".x-form-item, .x-table-layout-cell");
    if (formItem) {
      const extLabel = formItem.querySelector(".x-form-item-label, label");
      if (extLabel && extLabel !== el && extractCleanLabelText(extLabel)) {
        return extractCleanLabelText(extLabel);
      }
    }

    const currentTd = el.closest("td");
    if (currentTd) {
      const prevTd = currentTd.previousElementSibling;
      if (prevTd) {
        const prevLabel = prevTd.querySelector("label, .x-form-item-label") || prevTd;
        if (!prevTd.querySelector("input, textarea, select") && extractCleanLabelText(prevLabel)) {
          return extractCleanLabelText(prevLabel);
        }
      }

      const currentTr = currentTd.closest("tr");
      const prevTr = currentTr ? currentTr.previousElementSibling : null;
      if (prevTr && !prevTr.querySelector("input, textarea, select")) {
        const cellIndex = Array.from(currentTr.children).indexOf(currentTd);
        const upperTd = prevTr.children[cellIndex];
        if (upperTd && extractCleanLabelText(upperTd)) {
          return extractCleanLabelText(upperTd);
        }
      }
    }

    let parent = el.parentElement;
    for (let depth = 0; depth < 3 && parent; depth++) {
      if (parent.querySelectorAll('input:not([type="hidden"]), textarea').length > 1) break;
      const nearLabel = parent.querySelector("label, .x-form-item-label, span.label");
      if (nearLabel && nearLabel !== el && extractCleanLabelText(nearLabel)) {
        return extractCleanLabelText(nearLabel);
      }
      parent = parent.parentElement;
    }

    return "";
  }

  function getVisibleDatarows(expenseOnly = false) {
    return Array.from(document.querySelectorAll('[id$="_datarow"]')).filter((dr) => {
      if (!isElementVisible(dr)) return false;
      if (expenseOnly) {
        return dr.id.startsWith("Expense_") || dr.id.includes("Expense");
      }
      return true;
    });
  }

  function getLeftExpenseRows() {
    if (!isReportDetailScreen()) return [];

    const allRows = Array.from(document.querySelectorAll(".x-grid3-row")).filter(
      (row) => isElementVisible(row) && row.querySelector(".x-grid3-cell-inner")
    );

    const rowsWithChecker = allRows.filter((row) => {
      const hasChecker = Boolean(row.querySelector(".x-grid3-row-checker"));
      const isAuditOrSummary =
        row.closest("[id*='audit'], [id*='Audit'], [id*='summary'], [id*='Summary']") !== null;
      const rect = row.getBoundingClientRect();
      return hasChecker && !isAuditOrSummary && rect.left < window.innerWidth * 0.45;
    });

    if (rowsWithChecker.length > 0) return rowsWithChecker;

    const leftPaneRows = allRows.filter((row) => {
      const isAuditOrSummary =
        row.closest("[id*='audit'], [id*='Audit'], [id*='summary'], [id*='Summary']") !== null;
      if (isAuditOrSummary) return false;
      const rowRect = row.getBoundingClientRect();
      return rowRect.left < window.innerWidth * 0.45 && rowRect.width < window.innerWidth * 0.55;
    });

    if (leftPaneRows.length > 0) {
      const firstGrid = leftPaneRows[0].closest(".x-grid3");
      if (firstGrid) {
        return leftPaneRows.filter((row) => row.closest(".x-grid3") === firstGrid);
      }
    }

    return leftPaneRows;
  }

  function getAllVisibleFieldElementsInArea(useRightPaneOnly = true) {
    let minLeftPx = 0;
    if (useRightPaneOnly) {
      const leftRows = getLeftExpenseRows();
      if (leftRows.length > 0) {
        const rowRect = leftRows[0].getBoundingClientRect();
        if (rowRect.right > 0 && rowRect.right < window.innerWidth * 0.45) {
          minLeftPx = Math.max(0, rowRect.right - 20);
        }
      }
    }

    const collected = new Set();

    getVisibleDatarows(useRightPaneOnly).forEach((dr) => {
      collected.add(getValueElementFromDatarow(dr) || dr);
    });

    Array.from(document.querySelectorAll('[id$="_label_cell"]')).forEach((labelEl) => {
      if (useRightPaneOnly && !labelEl.id.includes("Expense")) return;
      const parentRow = labelEl.closest('[id$="_datarow"]') || labelEl;
      if (!isElementVisible(parentRow)) return;

      const baseId = labelEl.getAttribute("for") || labelEl.id.replace(/_label_cell$/, "");
      const targetEl = resolveTargetValueElement(baseId);
      if (targetEl) collected.add(targetEl);
    });

    Array.from(
      document.querySelectorAll('input.x-form-field, textarea.x-form-field, input[type="text"], input[type="TEXT"], textarea, select')
    ).forEach((el) => {
      if (!isElementVisible(el)) return;
      if (useRightPaneOnly && el.id && !el.id.includes("Expense") && !el.closest('[id*="Expense"]')) return;
      const type = (el.type || "").toLowerCase();
      if (type === "hidden" || type === "checkbox" || type === "radio") return;
      if (el.getBoundingClientRect().left >= minLeftPx) collected.add(el);
    });

    Array.from(
      document.querySelectorAll(".formTextDiv, .cReadOnlyInput, .x-form-display-field, .cReadOnlyLabel")
    ).forEach((el) => {
      if (!isElementVisible(el)) return;
      if (useRightPaneOnly && el.id && !el.id.includes("Expense") && !el.closest('[id*="Expense"]')) return;
      const tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (el.querySelector("input, textarea, select")) return;
      if (el.getBoundingClientRect().left >= minLeftPx) collected.add(el);
    });

    return Array.from(collected);
  }

  function hasVisibleExpenseForm() {
    return getVisibleDatarows(true).length > 0 || getAllVisibleFieldElementsInArea(true).length > 0;
  }

  async function waitForFormStable(maxWaitMs = 3500, stableDurationMs = 500) {
    const startTime = Date.now();
    let lastSignature = "";
    let stableStart = Date.now();

    while (Date.now() - startTime < maxWaitMs) {
      const currentSignature = getVisibleDatarows()
        .map((dr) => {
          const valEl = getValueElementFromDatarow(dr);
          const val = valEl ? extractElementValue(valEl) : "";
          return `${dr.id}:${dr.textContent.length}:${val}`;
        })
        .join("|");

      if (currentSignature !== "" && currentSignature === lastSignature) {
        if (Date.now() - stableStart >= stableDurationMs) return true;
      } else {
        lastSignature = currentSignature;
        stableStart = Date.now();
      }
      await sleep(150);
    }
    return false;
  }

  function extractFormDetails(useRightPaneOnly = true) {
    const data = {};
    const processedTargetIds = new Set();

    const addField = (labelName, value, fallbackSuffix) => {
      if (!labelName) return;
      if (Object.prototype.hasOwnProperty.call(data, labelName)) {
        if (data[labelName] === "" && value !== "") {
          data[labelName] = value;
        } else if (value !== "" && data[labelName] !== value) {
          data[`${labelName}_${fallbackSuffix}`] = value;
        }
      } else {
        data[labelName] = value;
      }
    };

    getVisibleDatarows(useRightPaneOnly).forEach((dr, index) => {
      const labelEl = dr.querySelector('[id$="_label_cell"], label');
      const labelName = extractCleanLabelText(labelEl);
      if (!labelName) return;

      const targetEl = getValueElementFromDatarow(dr);
      if (targetEl) {
        const value = extractElementValue(targetEl);
        if (targetEl.id) processedTargetIds.add(targetEl.id);
        addField(labelName, value, index + 1);
      }
    });

    const labelCells = Array.from(document.querySelectorAll('[id$="_label_cell"]')).filter((el) => {
      if (useRightPaneOnly && !el.id.includes("Expense")) return false;
      const parentRow = el.closest('[id$="_datarow"]') || el;
      return isElementVisible(parentRow);
    });

    labelCells.forEach((labelEl, index) => {
      const labelName = extractCleanLabelText(labelEl);
      if (!labelName) return;

      const baseId = labelEl.getAttribute("for") || labelEl.id.replace(/_label_cell$/, "");
      const targetEl = resolveTargetValueElement(baseId);
      if (targetEl && targetEl.id && processedTargetIds.has(targetEl.id)) return;

      let value = "";
      if (targetEl) {
        value = extractElementValue(targetEl);
        if (targetEl.id) processedTargetIds.add(targetEl.id);
      } else {
        const nextTd = labelEl.closest("td")?.nextElementSibling;
        if (nextTd) value = extractElementValue(nextTd);
      }
      addField(labelName, value, index + 1);
    });

    getAllVisibleFieldElementsInArea(useRightPaneOnly).forEach((el, index) => {
      if (el.id && processedTargetIds.has(el.id)) return;

      let labelName = findInputLabelText(el);
      if (!labelName) {
        const rawKey = el.name || el.id || `項目_${index + 1}`;
        const shortKey = rawKey.replace(/(_txtDiv|_cell|_datarow)$/, "").split("_").pop();
        labelName = FALLBACK_FIELD_LABELS[shortKey] || shortKey;
      }

      addField(labelName, extractElementValue(el), index + 1);
    });

    return data;
  }

  async function ensureExpenseTabActive() {
    for (let attempt = 0; attempt < 4; attempt++) {
      const tabInfo = getTabInfoByKeywords(["経費精算", "経費"]);
      if (!tabInfo) return false;
      if (tabInfo.isActive && hasVisibleExpenseForm()) return true;
      if (!tabInfo.isActive) clickTabStrong(tabInfo);

      const ok = await waitForCondition(() => {
        const latest = getTabInfoByKeywords(["経費精算", "経費"]);
        return Boolean(latest && latest.isActive);
      }, 1200, 150);

      if (ok) {
        await sleep(300);
        return true;
      }
    }
    return false;
  }

  function findExpenseTabListItem() {
    const li = document.getElementById("ExpenseTabPanel__expenseForm-Tab-Cards");
    return li && isElementVisible(li) ? li : null;
  }

  function isTabListItemActive(li) {
    return Boolean(li && li.classList.contains("x-tab-strip-active"));
  }

  function isExpenseTypeFieldPresent() {
    const labelCells = Array.from(document.querySelectorAll('[id$="_label_cell"], label')).filter((el) =>
      isElementVisible(el)
    );
    return labelCells.some((el) => {
      const text = normalizeLabel(el.textContent);
      return text === "経費タイプ" || text.includes("経費タイプ");
    });
  }

  function getExpenseTypeValue() {
    const data = extractFormDetails(true);
    return (data["経費タイプ"] || "").trim();
  }

  function isUnsavedChangesDialogPresent() {
    const yesBtn = findVisibleModalButtonByText(["はい"]);
    const noBtn = findVisibleModalButtonByText(["いいえ"]);
    return Boolean(yesBtn && noBtn);
  }

  async function dismissUnsavedChangesDialogIfPresent(preferSave) {
    if (!isUnsavedChangesDialogPresent()) return false;

    const targetText = preferSave ? "はい" : "いいえ";
    const btn = findVisibleModalButtonByText([targetText]);
    if (btn) {
      simulateExtClick(btn, "click");
      if (typeof btn.click === "function") btn.click();
      console.log(`【Concur旅費入力補助バッチ】変更破棄の確認ダイアログを検出し「${targetText}」をクリックしました`);
      await sleep(500);
    }
    return true;
  }

  async function ensureExpenseDetailTabActive(timeoutMs = CONFIG.timeoutMs) {
    const startTime = Date.now();
    const CLICK_COOLDOWN_MS = 1500;
    let lastClickTime = 0;

    while (Date.now() - startTime < timeoutMs) {
      await dismissUnsavedChangesDialogIfPresent(!CONFIG.dryRun);

      if (getExpenseTypeValue()) {
        return true;
      }

      const tabLi = findExpenseTabListItem();

      if (tabLi && !isTabListItemActive(tabLi)) {
        const now = Date.now();
        if (now - lastClickTime > CLICK_COOLDOWN_MS) {
          const anchor = tabLi.querySelector("a.x-tab-right") || tabLi.querySelector("a") || tabLi;
          if (typeof anchor.click === "function") anchor.click();
          simulateExtClick(anchor, "click");
          lastClickTime = now;
        }
      }

      await sleep(200);
    }

    return false;
  }

  function matchRequiredHeaderKey(label) {
    const norm = normalizeLabel(label);
    return REQUIRED_REPORT_HEADER_FIELDS.find(
      (req) => norm === req || norm.includes(req) || req.includes(norm)
    );
  }

  function extractHeaderFieldsFromCurrentDom() {
    const found = {};
    Object.entries(extractFormDetails(false)).forEach(([k, v]) => {
      const matchedReq = matchRequiredHeaderKey(k);
      if (matchedReq && v) found[matchedReq] = v;
    });

    const labels = Array.from(
      document.querySelectorAll("label, .x-form-item-label, th, td, span")
    ).filter((el) => isElementVisible(el) && el.children.length === 0);

    labels.forEach((el) => {
      const matchedReq = matchRequiredHeaderKey(el.innerText);
      if (!matchedReq || found[matchedReq]) return;

      const container = el.closest(".x-form-item, tr, .divcell");
      if (container) {
        const valEl = container.querySelector(
          "input:not([type='hidden']), textarea, .formTextDiv, .cReadOnlyInput, .x-form-display-field, td:last-child"
        );
        if (valEl && valEl !== el) {
          const val = extractElementValue(valEl);
          if (val && normalizeLabel(val) !== matchedReq) {
            found[matchedReq] = val;
          }
        }
      }
    });

    return found;
  }

  async function ensureReportHeaderDetails(listRowData) {
    const result = {};
    REQUIRED_REPORT_HEADER_FIELDS.forEach((field) => {
      result[field] = listRowData[field] || "";
    });

    const isAllCollected = () => REQUIRED_REPORT_HEADER_FIELDS.every((f) => Boolean(result[f]));
    if (isAllCollected()) return result;

    Object.assign(result, extractHeaderFieldsFromCurrentDom());
    if (isAllCollected()) return result;

    const headerTabInfo = getTabInfoByKeywords(["レポートヘッダー"]);
    if (headerTabInfo) {
      if (!headerTabInfo.isActive) {
        clickTabStrong(headerTabInfo);
        await sleep(600);
        await waitForFormStable(2500, 400);
      }
      Object.assign(result, extractHeaderFieldsFromCurrentDom());
      await ensureExpenseTabActive();
    }

    return result;
  }

  function extractReportHeader() {
    const titleSpan = document.querySelector("#ReportInfoDivForProcessor");
    const empSpan = document.querySelector("#ReportEmpName");

    let reportTitle = "";
    let empInfo = "";

    if (empSpan) {
      empInfo = empSpan.innerText.trim().replace(/^\[|\]$/g, "");
    }
    if (titleSpan) {
      const fullText = titleSpan.innerText.trim();
      const empRawText = empSpan ? empSpan.innerText.trim() : "";
      reportTitle = fullText.replace(empRawText, "").trim();
    }

    return {
      "レポート名": reportTitle,
      "申請者情報": empInfo,
    };
  }

  async function returnToSearchResults() {
    if (!isReportDetailScreen() && getVisibleReportRows().length > 0) return true;

    const backLink = findBackToListLink();
    if (!backLink) {
      console.error("  <- 【エラー】#reports-backlink が見つかりませんでした。");
      return false;
    }

    simulateExtClick(backLink, "click");
    if (typeof backLink.click === "function") backLink.click();

    const innerAnchor = backLink.querySelector("a");
    if (innerAnchor) {
      simulateExtClick(innerAnchor, "click");
      innerAnchor.click();
    }

    const returned = await waitForCondition(
      () => !isReportDetailScreen() && getVisibleReportRows().length > 0,
      CONFIG.timeoutMs,
      200
    );

    if (returned) await sleep(600);
    return returned;
  }

  function logDiagnostics(contextMsg) {
    const visibleTabs = Array.from(document.querySelectorAll("ul.x-tab-strip li em > span > span, .x-tab-strip-text"))
      .filter((el) => isElementVisible(el))
      .map((el) => {
        const li = el.closest("li");
        const activeMark = li && li.classList.contains("x-tab-strip-active") ? "(選択中)" : "";
        return `${el.textContent.trim()}${activeMark}`;
      });
    const rightCount = getAllVisibleFieldElementsInArea(true).length;
    const allCount = getAllVisibleFieldElementsInArea(false).length;
    const leftRowCount = getLeftExpenseRows().length;
    const datarowCount = getVisibleDatarows(true).length;

    console.error(`【Concur旅費入力補助バッチ 診断ログ】${contextMsg}`);
    console.error(`  - 見えているタブ一覧: ${JSON.stringify(visibleTabs)}`);
    console.error(`  - 左明細行数: ${leftRowCount} / 項目数（詳細エリア内 / 画面全体 / Expense_datarow）: ${rightCount} / ${allCount} / ${datarowCount}`);
  }

  // 「次へ」ページングボタンが無効化されているか(=最後のページか)を判定する。
  function isNextPageDisabled() {
    const pageNext = findPagingButtonByClass("x-tbar-page-next");
    if (!pageNext) return true;
    return pageNext.container.classList.contains("x-item-disabled");
  }

  // 「次へ」ページングボタンをクリックし、ページング情報テキスト
  // (例:「5000 件中 1 - 10 を表示」)が変化するまで待つ。
  async function goToNextReportPage(timeoutMs = CONFIG.timeoutMs) {
    const pageNext = findPagingButtonByClass("x-tbar-page-next");
    if (!pageNext || pageNext.container.classList.contains("x-item-disabled")) {
      return false;
    }

    const beforeText = getPagingInfoText();

    simulateExtClick(pageNext.button, "click");
    if (typeof pageNext.button.click === "function") pageNext.button.click();

    const changed = await waitForCondition(() => {
      const current = getPagingInfoText();
      return current !== "" && current !== beforeText;
    }, timeoutMs, 200);

    if (changed) {
      await sleep(500);
    }

    return changed;
  }

  window.RyohiApp.extractor = {
    getVisibleReportRows,
    getReportGridColumnMap,
    extractListRowData,
    getLeftExpenseRows,
    getAllVisibleFieldElementsInArea,
    hasVisibleExpenseForm,
    waitForFormStable,
    extractFormDetails,
    ensureExpenseTabActive,
    findExpenseTabListItem,
    isExpenseTypeFieldPresent,
    getExpenseTypeValue,
    isUnsavedChangesDialogPresent,
    dismissUnsavedChangesDialogIfPresent,
    ensureExpenseDetailTabActive,
    ensureReportHeaderDetails,
    extractReportHeader,
    returnToSearchResults,
    logDiagnostics,
    isNextPageDisabled,
    goToNextReportPage,
  };
})();