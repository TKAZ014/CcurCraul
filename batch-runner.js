// ===================================================================
// batch-runner.js
// 検索結果一覧の全レポート・全明細を巡回し、ルールエンジンで判定した
// 値を入力エンジンで自動入力。結果をCSVログに出力する。
// ===================================================================
window.RyohiApp = window.RyohiApp || {};

(() => {
  const { CONFIG } = window.RyohiApp.config;
  const { sleep, simulateExtClick, waitForCondition, isReportDetailScreen } = window.RyohiApp.dom;
  const {
    getVisibleReportRows,
    getReportGridColumnMap,
    extractListRowData,
    getLeftExpenseRows,
    hasVisibleExpenseForm,
    waitForFormStable,
    extractFormDetails,
    ensureExpenseDetailTabActive,
    dismissUnsavedChangesDialogIfPresent,
    extractReportHeader,
    returnToSearchResults,
    logDiagnostics,
  } = window.RyohiApp.extractor;
  const { decideAssistantPlan } = window.RyohiApp.ruleEngine;
  const { autoSetFieldValue, clearFieldValue, clickSaveExpenseButton } = window.RyohiApp.inputEngine;

  function formatCsvRow(values) {
    return values.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",") + "\r\n";
  }

  function generateLogFilename() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    return `入力補助ログ_${ts}.csv`;
  }

  const LOG_COLUMNS = [
    "レポートNo",
    "明細No",
    "レポート名",
    "従業員名",
    "対象者区分",
    "対象者区分判定理由",
    "経費タイプ",
    "勘定科目コード",
    "形態別科目コード",
    "税区分コード",
    "自動選択項目",
    "保存状態",
    "ステータス",
    "詳細",
  ];

  async function processOneExpenseLine(rulesBundle, taishoKubun) {
    const formDetails = extractFormDetails(true);
    const plan = decideAssistantPlan(formDetails, taishoKubun, rulesBundle);

    if (plan.skip) {
      return {
        status: plan.error ? "エラー" : "スキップ",
        detail: plan.reason,
        saveStatus: "対象外",
        formDetails,
        plan: null,
      };
    }

    const r1 = await autoSetFieldValue(["Custom12Name"], plan.kanjoCode, true);
    if (!r1.success) {
      return { status: "エラー", detail: `勘定科目: ${r1.message}`, saveStatus: "未保存", formDetails, plan };
    }
    await sleep(800);

    const r2 = await autoSetFieldValue(["Custom13Name", "TaxCode", "TaxCodeName", "Tax"], plan.zeiCode, true);
    if (!r2.success) {
      return { status: "エラー", detail: `税区分: ${r2.message}`, saveStatus: "未保存", formDetails, plan };
    }
    await sleep(800);

    if (plan.keitaiCode === null) {
      await clearFieldValue(["Custom14Name"]);
    } else {
      const r3 = await autoSetFieldValue(["Custom14Name"], plan.keitaiCode, true);
      if (!r3.success) {
        return { status: "エラー", detail: `形態別科目: ${r3.message}`, saveStatus: "未保存", formDetails, plan };
      }
    }

    const saveResult = await clickSaveExpenseButton(CONFIG.dryRun);
    const autoSelectionText = plan.log.autoSelections.join(" / ");
    const saveStatusText = saveResult.skipped
      ? "テスト(未保存)"
      : saveResult.success
      ? "保存済"
      : `保存失敗:${saveResult.message}`;

    if (!saveResult.success && !saveResult.skipped) {
      return {
        status: "エラー",
        detail: `${autoSelectionText}`.trim(),
        saveStatus: saveStatusText,
        formDetails,
        plan,
      };
    }

    return {
      status: "成功",
      detail: autoSelectionText,
      saveStatus: saveStatusText,
      formDetails,
      plan,
    };
  }

  function buildErrorLogRecord(r, i, reportHeader, listRowData, effectiveKubun, taishoReason, reasonText) {
    return {
      "レポートNo": r + 1,
      "明細No": i + 1,
      "レポート名": reportHeader["レポート名"] || "",
      "従業員名": listRowData["従業員名"] || "",
      "対象者区分": effectiveKubun,
      "対象者区分判定理由": taishoReason,
      "経費タイプ": "",
      "勘定科目コード": "",
      "形態別科目コード": "",
      "税区分コード": "",
      "自動選択項目": "",
      "保存状態": "未保存",
      "ステータス": "エラー",
      "詳細": reasonText,
    };
  }

  async function runBatchAssistant(rulesBundle, dirHandle, statusEl, selectedLimit) {
    const maxReportsLimit = selectedLimit > 0 ? selectedLimit : CONFIG.maxReports;
    const initialRows = getVisibleReportRows();
    if (initialRows.length === 0) {
      alert("検索結果の行が見つかりませんでした。検索結果一覧画面で実行してください。");
      return;
    }

    const colMap = getReportGridColumnMap();
    const targetReportsCount = Math.min(initialRows.length, maxReportsLimit > 0 ? maxReportsLimit : initialRows.length);
    const logFilename = generateLogFilename();
    const logRecords = [];
    let processedReports = 0;
    let abortedReason = null;

    try {
      for (let r = 0; r < targetReportsCount; r++) {
        if (abortedReason) break;

        const currentRows = getVisibleReportRows();
        const targetRow = currentRows[r];
        if (!targetRow) {
          abortedReason = `レポート${r + 1}件目の行が見つかりません`;
          break;
        }

        const listRowData = extractListRowData(targetRow, colMap);
        const taishoRaw = listRowData["カスタム 07-職員番号・旅行者・相手先"] || "";
        const taishoInfo = window.ConcurLogic.classifyTaishoKubun(taishoRaw);
        const effectiveKubun = taishoInfo.kubun || CONFIG.fallbackTaishoKubun;
        const taishoReason = taishoInfo.kubun
          ? taishoInfo.reason
          : `${taishoInfo.reason} → 既定値「${effectiveKubun}」を使用`;

        statusEl.textContent = `処理中: レポート ${r + 1}/${targetReportsCount}件目`;

        const cellsInRow = Array.from(targetRow.querySelectorAll(".x-grid3-cell-inner"));
        const titleCell = cellsInRow.find((c) => c.innerText.trim().length > 3) || targetRow;
        targetRow.scrollIntoView({ behavior: "smooth", block: "center" });
        simulateExtClick(titleCell, CONFIG.reportOpenAction);

        const opened = await waitForCondition(() => isReportDetailScreen(), CONFIG.timeoutMs, 200);
        if (!opened) {
          abortedReason = `レポート${r + 1}件目の詳細画面が開きませんでした`;
          break;
        }

        await waitForCondition(() => getLeftExpenseRows().length > 0, 4000, 200);
        const leftRows = getLeftExpenseRows();
        const reportHeader = extractReportHeader();

        const targetLineCount =
          CONFIG.maxExpenseLines > 0 ? Math.min(leftRows.length, CONFIG.maxExpenseLines) : leftRows.length;

        if (leftRows.length === 0) {
          logRecords.push({
            "レポートNo": r + 1,
            "明細No": 0,
            "レポート名": reportHeader["レポート名"] || "",
            "従業員名": listRowData["従業員名"] || "",
            "対象者区分": effectiveKubun,
            "対象者区分判定理由": taishoReason,
            "経費タイプ": "",
            "勘定科目コード": "",
            "形態別科目コード": "",
            "税区分コード": "",
            "自動選択項目": "",
            "保存状態": "対象外",
            "ステータス": "スキップ",
            "詳細": "明細が0件でした",
          });
        }

        for (let i = 0; i < targetLineCount; i++) {
          const latestRows = getLeftExpenseRows();
          const expenseRow = latestRows[i];
          if (!expenseRow) break;

          const prevSnapshot = JSON.stringify(extractFormDetails(true));
          const expenseCells = Array.from(expenseRow.querySelectorAll(".x-grid3-cell-inner"));
          const clickCell =
            expenseCells.find((c) => !c.querySelector(".x-grid3-row-checker") && c.innerText.trim() !== "") ||
            expenseCells[0] ||
            expenseRow;

          expenseRow.scrollIntoView({ behavior: "smooth", block: "center" });
          simulateExtClick(clickCell, "click");
          if (typeof clickCell.click === "function") clickCell.click();

          await sleep(500);

          // ★追加: 明細クリック直後に変更破棄の確認ダイアログが出ていれば、ここで先に処理する
          await dismissUnsavedChangesDialogIfPresent(!CONFIG.dryRun);

          // フェーズ1: タブのクリック(連打しない)と「経費タイプ」の実際の値の取得を
          // ここで完結させる(最大 CONFIG.timeoutMs = 既定10秒)
          const tabReady = await ensureExpenseDetailTabActive(CONFIG.timeoutMs);

          if (!tabReady) {
            const reasonText = `${CONFIG.timeoutMs / 1000}秒以内に「経費タイプ」の値を取得できなかったため、この明細をスキップしました`;
            logDiagnostics(`レポート${r + 1}-明細${i + 1}: ${reasonText}`);

            logRecords.push(
              buildErrorLogRecord(r, i, reportHeader, listRowData, effectiveKubun, taishoReason, reasonText)
            );

            // ★追加: config.jsonのstopOnExpenseTypeTimeoutがtrueの場合は、
            // ここでバッチ全体を即座に停止する(明細ループ・レポートループの両方をbreak)
            if (CONFIG.stopOnExpenseTypeTimeout) {
              abortedReason = `レポート${r + 1}・明細${i + 1}で「経費タイプ」の取得に${CONFIG.timeoutMs / 1000}秒以上かかったため、全処理を停止しました`;
              break;
            }

            statusEl.textContent = `処理中: レポート ${r + 1}/${targetReportsCount}件目（${i + 1}/${targetLineCount}明細・タイムアウト）`;
            if (i < targetLineCount - 1) await sleep(400);
            continue;
          }

          // フェーズ2: タブは既に確認済みなので、ここではタブを再クリックせず
          // フォームの描画安定・行選択状態の変化だけを短時間で確認する
          const formReady = await waitForCondition(() => {
            if (!hasVisibleExpenseForm()) return false;
            if (i > 0) {
              const currentSnapshot = JSON.stringify(extractFormDetails(true));
              const isRowSelected = expenseRow.classList.contains("x-grid3-row-selected");
              return currentSnapshot !== prevSnapshot || isRowSelected;
            }
            return true;
          }, 3000, 200);

          let result;
          if (!formReady) {
            logDiagnostics(`レポート${r + 1}-明細${i + 1}: 明細フォームが表示されませんでした`);
            result = {
              status: "エラー",
              detail: "明細フォーム表示タイムアウト",
              saveStatus: "未保存",
              formDetails: {},
              plan: null,
            };
          } else {
            await waitForFormStable(3500, 500);
            result = await processOneExpenseLine(rulesBundle, effectiveKubun);
          }

          logRecords.push({
            "レポートNo": r + 1,
            "明細No": i + 1,
            "レポート名": reportHeader["レポート名"] || "",
            "従業員名": listRowData["従業員名"] || "",
            "対象者区分": effectiveKubun,
            "対象者区分判定理由": taishoReason,
            "経費タイプ": result.formDetails?.["経費タイプ"] || "",
            "勘定科目コード": result.plan?.kanjoCode || "",
            "形態別科目コード": result.plan?.keitaiCode || "",
            "税区分コード": result.plan?.zeiCode || "",
            "自動選択項目": result.detail || "",
            "保存状態": result.saveStatus || "",
            "ステータス": result.status,
            "詳細": result.status !== "成功" ? result.detail : "",
          });

          statusEl.textContent = `処理中: レポート ${r + 1}/${targetReportsCount}件目（${i + 1}/${targetLineCount}明細）`;
          if (i < targetLineCount - 1) await sleep(400);
        }

        if (abortedReason) break;

        if (targetLineCount < leftRows.length) {
          logRecords.push({
            "レポートNo": r + 1,
            "明細No": `${targetLineCount + 1}〜${leftRows.length}`,
            "レポート名": reportHeader["レポート名"] || "",
            "従業員名": listRowData["従業員名"] || "",
            "対象者区分": effectiveKubun,
            "対象者区分判定理由": taishoReason,
            "経費タイプ": "",
            "勘定科目コード": "",
            "形態別科目コード": "",
            "税区分コード": "",
            "自動選択項目": "",
            "保存状態": "対象外",
            "ステータス": "スキップ",
            "詳細": `config.jsonのmaxExpenseLines(${CONFIG.maxExpenseLines})により未処理`,
          });
        }

        processedReports++;
        if (processedReports >= targetReportsCount) break;

        const returned = await returnToSearchResults();
        if (!returned) {
          abortedReason = "検索結果一覧へ戻れませんでした";
          break;
        }
      }
    } finally {
      if (logRecords.length > 0 && dirHandle) {
        const fileHandle = await dirHandle.getFileHandle(logFilename, { create: true });
        const writable = await fileHandle.createWritable();
        try {
          await writable.write("\uFEFF");
          await writable.write(formatCsvRow(LOG_COLUMNS));
          for (const rec of logRecords) {
            await writable.write(formatCsvRow(LOG_COLUMNS.map((c) => rec[c] ?? "")));
          }
        } finally {
          await writable.close();
        }
      }
    }

    const successCount = logRecords.filter((r) => r["ステータス"] === "成功").length;
    const errorCount = logRecords.filter((r) => r["ステータス"] === "エラー").length;
    const skipCount = logRecords.filter((r) => r["ステータス"] === "スキップ").length;

    if (abortedReason) {
      statusEl.style.color = "#fca5a5";
      statusEl.textContent = `【中止】${abortedReason}`;
      alert(
        `処理を中止しました。\n理由: ${abortedReason}\n\n成功:${successCount} / スキップ:${skipCount} / エラー:${errorCount}\nログ: ${logFilename}`
      );
    } else {
      statusEl.style.color = "#86efac";
      statusEl.textContent = `完了！成功:${successCount} / スキップ:${skipCount} / エラー:${errorCount}`;
      alert(
        `処理が完了しました。\n成功:${successCount} / スキップ:${skipCount} / エラー:${errorCount}\nログ: ${logFilename}\n\n${
          CONFIG.dryRun ? "※テストモードのため実際の保存は行っていません。" : "※保存を実行しました。"
        }`
      );
    }
  }

  window.RyohiApp.batchRunner = { runBatchAssistant };
})();