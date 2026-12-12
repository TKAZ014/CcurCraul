// ===================================================================
// batch-runner.js
// 検索結果一覧の全レポート・全明細を巡回し、ルールエンジンで判定した
// 値を入力エンジンで自動入力。結果をCSVログに出力する。
// 検索結果が複数ページにわたる場合、ページ送りを行いながら継続する。
// 大量件数処理時はメモリ節約のため、一定「レポート件数」ごとにログを分割保存する。
// ===================================================================
window.RyohiApp = window.RyohiApp || {};

(() => {
  const { CONFIG } = window.RyohiApp.config;
  const {
    sleep,
    simulateExtClick,
    waitForCondition,
    isReportDetailScreen,
    getNewSuppressedNativeDialogs,
    getSuppressedNativeDialogCount,
    scrollIntoViewAndSettle, // ★追加: スクロール完了待ち付きのscrollIntoView
  } = window.RyohiApp.dom;
  const {
    getVisibleReportRows,
    getReportGridColumnMap,
    extractListRowData,
    getLeftExpenseRows,
    hasVisibleExpenseForm,
    waitForFormStable,
    extractFormDetails,
    ensureExpenseDetailTabActive,
    doesExpenseDetailTabExistInDom,
    dismissUnsavedChangesDialogIfPresent,
    extractReportHeader,
    returnToSearchResults,
    logDiagnostics,
    isNextPageDisabled,
    goToNextReportPage,
  } = window.RyohiApp.extractor;
  const { decideAssistantPlan } = window.RyohiApp.ruleEngine;
  const { findTargetElement, autoSetFieldValue, clearFieldValue, clickSaveExpenseButton } = window.RyohiApp.inputEngine;

  function formatCsvRow(values) {
    return values.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",") + "\r\n";
  }

  function generateLogFilename(baseTimestamp, partNo) {
    const suffix = partNo ? `_part${partNo}` : "";
    return `入力補助ログ_${baseTimestamp}${suffix}.csv`;
  }

  function buildTimestamp() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  }

  function readCurrentFieldDisplayValue(fieldSuffixes) {
    const el = findTargetElement(fieldSuffixes);
    if (!el) return "";
    if (el.tagName && el.tagName.toLowerCase() === "select") {
      const opt = el.options[el.selectedIndex];
      return (opt ? opt.text.trim() : "") || el.value || "";
    }
    return (el.value || "").trim();
  }

  function buildSuppressedDialogNote(sinceCount) {
    const newDialogs = getNewSuppressedNativeDialogs(sinceCount);
    if (newDialogs.length === 0) return "";
    const texts = newDialogs.map((d) => `[${d.type}] ${d.message}`);
    return `ブラウザ標準ダイアログを検出・自動応答(${newDialogs.length}件): ${texts.join(" / ")}`;
  }

  const LOG_COLUMNS = [
    "レポートNo",
    "明細No",
    "レポート名",
    "従業員名",
    "対象者区分",
    "対象者区分判定理由",
    "経費タイプ",
    "財源",
    "国内/国外",
    "目的",
    "勘定科目コード",
    "勘定科目(画面表示値)",
    "税区分コード",
    "税区分(画面表示値)",
    "形態別科目コード",
    "形態別科目(画面表示値)",
    "自動選択項目",
    "保存状態",
    "ステータス",
    "詳細",
  ];

  async function writeLogRecordsToFile(dirHandle, filename, records) {
    if (!dirHandle || records.length === 0) return;
    const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write("\uFEFF");
      await writable.write(formatCsvRow(LOG_COLUMNS));
      for (const rec of records) {
        await writable.write(formatCsvRow(LOG_COLUMNS.map((c) => rec[c] ?? "")));
      }
    } finally {
      await writable.close();
    }
  }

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
        fieldDisplayValues: { kanjo: "", zei: "", keitai: "" },
      };
    }

    const r1 = await autoSetFieldValue(["Custom12Name"], plan.kanjoCode, true);
    const kanjoDisplayAfter1 = readCurrentFieldDisplayValue(["Custom12Name"]);
    if (!r1.success) {
      return {
        status: "エラー",
        detail: `勘定科目: ${r1.message}`,
        saveStatus: "未保存",
        formDetails,
        plan,
        fieldDisplayValues: { kanjo: kanjoDisplayAfter1, zei: "", keitai: "" },
      };
    }
    await sleep(800);

    const r2 = await autoSetFieldValue(["Custom13Name", "TaxCode", "TaxCodeName", "Tax"], plan.zeiCode, true);
    const zeiDisplayAfter2 = readCurrentFieldDisplayValue(["Custom13Name", "TaxCode", "TaxCodeName", "Tax"]);
    if (!r2.success) {
      return {
        status: "エラー",
        detail: `税区分: ${r2.message}`,
        saveStatus: "未保存",
        formDetails,
        plan,
        fieldDisplayValues: { kanjo: kanjoDisplayAfter1, zei: zeiDisplayAfter2, keitai: "" },
      };
    }
    await sleep(800);

    let keitaiDisplayAfter3 = "";
    if (plan.keitaiCode === null) {
      await clearFieldValue(["Custom14Name"]);
      keitaiDisplayAfter3 = readCurrentFieldDisplayValue(["Custom14Name"]);
    } else {
      const r3 = await autoSetFieldValue(["Custom14Name"], plan.keitaiCode, true);
      keitaiDisplayAfter3 = readCurrentFieldDisplayValue(["Custom14Name"]);
      if (!r3.success) {
        return {
          status: "エラー",
          detail: `形態別科目: ${r3.message}`,
          saveStatus: "未保存",
          formDetails,
          plan,
          fieldDisplayValues: { kanjo: kanjoDisplayAfter1, zei: zeiDisplayAfter2, keitai: keitaiDisplayAfter3 },
        };
      }
    }

    const fieldDisplayValues = { kanjo: kanjoDisplayAfter1, zei: zeiDisplayAfter2, keitai: keitaiDisplayAfter3 };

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
        fieldDisplayValues,
      };
    }

    return {
      status: "成功",
      detail: autoSelectionText,
      saveStatus: saveStatusText,
      formDetails,
      plan,
      fieldDisplayValues,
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
      "財源": "",
      "国内/国外": "",
      "目的": "",
      "勘定科目コード": "",
      "勘定科目(画面表示値)": "",
      "税区分コード": "",
      "税区分(画面表示値)": "",
      "形態別科目コード": "",
      "形態別科目(画面表示値)": "",
      "自動選択項目": "",
      "保存状態": "未保存",
      "ステータス": "エラー",
      "詳細": reasonText,
    };
  }

  function buildResultLogRecord(r, i, reportHeader, listRowData, effectiveKubun, taishoReason, result) {
    const fd = result.formDetails || {};
    const fdv = result.fieldDisplayValues || {};
    return {
      "レポートNo": r + 1,
      "明細No": i + 1,
      "レポート名": reportHeader["レポート名"] || "",
      "従業員名": listRowData["従業員名"] || "",
      "対象者区分": effectiveKubun,
      "対象者区分判定理由": taishoReason,
      "経費タイプ": fd["経費タイプ"] || "",
      "財源": fd["財源"] || "",
      "国内/国外": fd["国内/国外"] || fd["国内／国外"] || "",
      "目的": fd["目的"] || "",
      "勘定科目コード": result.plan?.kanjoCode || "",
      "勘定科目(画面表示値)": fdv.kanjo || "",
      "税区分コード": result.plan?.zeiCode || "",
      "税区分(画面表示値)": fdv.zei || "",
      "形態別科目コード": result.plan?.keitaiCode || "",
      "形態別科目(画面表示値)": fdv.keitai || "",
      "自動選択項目": result.detail || "",
      "保存状態": result.saveStatus || "",
      "ステータス": result.status,
      "詳細": result.status !== "成功" ? result.detail : "",
    };
  }

  // 明細行をクリックした後、右側フォームの内容が「本当に」前の明細から
  // 変化したことを確認する。行の選択クラス(x-grid3-row-selected)だけでは、
  // パネルの内容更新より先に付いてしまうことがあり、それだけで「準備OK」と
  // 判定すると、前の明細の古いデータのまま処理してしまう危険があるため、
  // 「内容が変化したこと」を必須条件にする。
  // 変化しない場合は1回だけ再クリックしてリトライし、それでも変化しなければ
  // 呼び出し元でエラーとして扱い、保存せずスキップさせる。
  async function waitForGenuineFormUpdate(expenseRow, clickCell, prevSnapshot, isFirstLine) {
    const checkChanged = () => {
      if (!hasVisibleExpenseForm()) return false;
      if (isFirstLine) return true;
      const current = JSON.stringify(extractFormDetails(true));
      return current !== prevSnapshot;
    };

    // ★追加: 200msごとの状態タイムラインを記録する
    const timeline = [];
    const recordTick = () => {
      timeline.push(window.RyohiApp.extractor.captureQuickStateSnapshot());
    };

    const waitWithTimeline = async (timeoutMs) => {
      const startTime = Date.now();
      while (Date.now() - startTime < timeoutMs) {
        recordTick();
        if (checkChanged()) return true;
        await sleep(200);
      }
      recordTick();
      return false;
    };

    let ok = await waitWithTimeline(3000);
    if (ok || isFirstLine) {
      if (!ok) console.warn("【行選択タイムライン】(1回目失敗・isFirstLine)", timeline);
      return { ok, retried: false, timeline };
    }

    await scrollIntoViewAndSettle(expenseRow, { block: "center" });
    if (typeof clickCell.click === "function") clickCell.click();
    await sleep(600);

    ok = await waitWithTimeline(3000);

    if (!ok) {
      console.warn("【行選択タイムライン・最終結果】", JSON.stringify(timeline, null, 2));
    }

    return { ok, retried: true, timeline };
  }

  async function processOneReport(globalReportIndex, targetRow, colMap, rulesBundle, logRecords, statusEl, totalLabel) {
    const r = globalReportIndex;

    const listRowData = extractListRowData(targetRow, colMap);
    const taishoRaw = listRowData["カスタム 07-職員番号・旅行者・相手先"] || "";
    const taishoInfo = window.ConcurLogic.classifyTaishoKubun(taishoRaw);
    const effectiveKubun = taishoInfo.kubun || CONFIG.fallbackTaishoKubun;
    const taishoReason = taishoInfo.kubun
      ? taishoInfo.reason
      : `${taishoInfo.reason} → 既定値「${effectiveKubun}」を使用`;

    statusEl.textContent = `処理中: レポート ${r + 1}/${totalLabel}件目`;

    const cellsInRow = Array.from(targetRow.querySelectorAll(".x-grid3-cell-inner"));
    const titleCell = cellsInRow.find((c) => c.innerText.trim().length > 3) || targetRow;

    await scrollIntoViewAndSettle(targetRow, { block: "center" });
    simulateExtClick(titleCell, CONFIG.reportOpenAction);

    const opened = await waitForCondition(() => isReportDetailScreen(), CONFIG.timeoutMs, 200);
    if (!opened) {
      return { aborted: `レポート${r + 1}件目の詳細画面が開きませんでした` };
    }

    await waitForCondition(() => getLeftExpenseRows().length > 0, 4000, 200);
    const leftRows = getLeftExpenseRows();
    // ★変更: レポート名の描画が遅れているケースがあったため、取得できるまで少し待つ
    const reportHeader = await window.RyohiApp.extractor.waitAndExtractReportHeader(3000);

    const targetLineCount =
      CONFIG.maxExpenseLines > 0 ? Math.min(leftRows.length, CONFIG.maxExpenseLines) : leftRows.length;

    if (leftRows.length === 0) {
      const record = buildErrorLogRecord(r, 0, reportHeader, listRowData, effectiveKubun, taishoReason, "明細が0件でした");
      record["ステータス"] = "スキップ";
      logRecords.push(record);
    }

    for (let i = 0; i < targetLineCount; i++) {
      const dialogCountBeforeLine = getSuppressedNativeDialogCount();

      const latestRows = getLeftExpenseRows();
      const expenseRow = latestRows[i];
      if (!expenseRow) break;

      // ★追加: 一覧表示の時点(明細を開く前)での「経費タイプ」列のテキストを取得しておく。
      // 以降、スキップ・エラーとなった場合でも、ログの「経費タイプ」欄を空のままにせず
      // ここで取得した値を使って埋める。
      const expenseTypeTextFromList = window.RyohiApp.extractor.getExpenseTypeTextFromRow(expenseRow);

      if (CONFIG.targetExpenseTypePrefixes.length > 0) {
        const listPrefix = expenseTypeTextFromList.charAt(0).toUpperCase();
        if (listPrefix && !CONFIG.targetExpenseTypePrefixes.includes(listPrefix)) {
          const record = buildErrorLogRecord(
            r,
            i,
            reportHeader,
            listRowData,
            effectiveKubun,
            taishoReason,
            `一覧表示の時点で経費タイプの先頭文字(${listPrefix})がconfig.jsonのtargetExpenseTypePrefixes(${CONFIG.targetExpenseTypePrefixes.join(
              ", "
            )})に含まれないため、明細を開かずスキップしました`
          );
          record["経費タイプ"] = expenseTypeTextFromList; // ★追加
          record["ステータス"] = "スキップ";
          logRecords.push(record);

          statusEl.textContent = `処理中: レポート ${r + 1}/${totalLabel}件目（${i + 1}/${targetLineCount}明細・対象外行）`;
          if (i < targetLineCount - 1) await sleep(200);
          continue;
        }
      }

      const prevSnapshot = JSON.stringify(extractFormDetails(true));
      const expenseCells = Array.from(expenseRow.querySelectorAll(".x-grid3-cell-inner"));

      const clickCell =
        expenseCells.find((c) => {
          const td = c.closest("td");
          const tdClassName = td ? td.className : "";
          const isCheckerColumn =
            tdClassName.indexOf("row-checker") !== -1 || (c.className || "").indexOf("row-checker") !== -1;
          if (isCheckerColumn) return false;
          return c.innerText.trim() !== "";
        }) ||
        expenseCells[0] ||
        expenseRow;

      await scrollIntoViewAndSettle(expenseRow, { block: "center" });
      simulateExtClick(clickCell, "click");
      if (typeof clickCell.click === "function") clickCell.click();

      await sleep(500);

      await dismissUnsavedChangesDialogIfPresent(!CONFIG.dryRun);

      let tabResult = await ensureExpenseDetailTabActive(CONFIG.timeoutMs);
      let tabReady = tabResult.ready;
      let recoveryNote = "";

      if (!tabReady && tabResult.reason === "not-expense-line") {
        logDiagnostics(
          `レポート${r + 1}-明細${i + 1}: この行には「経費精算」タブが存在せず(サマリー表示のみ)、通常の経費明細ではないと判断してスキップします`,
          expenseRow
        );

        const record = buildErrorLogRecord(
          r,
          i,
          reportHeader,
          listRowData,
          effectiveKubun,
          taishoReason,
          "この行は経費明細ではないと判断されたためスキップしました(レポート末尾の合計行等の可能性)"
        );
        record["経費タイプ"] = expenseTypeTextFromList; // ★追加
        record["ステータス"] = "スキップ";
        logRecords.push(record);

        statusEl.textContent = `処理中: レポート ${r + 1}/${totalLabel}件目（${i + 1}/${targetLineCount}明細・対象外行）`;
        if (i < targetLineCount - 1) await sleep(400);
        continue;
      }

      if (!tabReady && !doesExpenseDetailTabExistInDom()) {
        logDiagnostics(
          `レポート${r + 1}-明細${i + 1}: 「経費精算」タブがDOM上から消失していたため、行の再クリックによる復旧を試みます`,
          expenseRow
        );

        await scrollIntoViewAndSettle(expenseRow, { block: "center" });
        if (typeof clickCell.click === "function") clickCell.click();
        await sleep(700);
        await dismissUnsavedChangesDialogIfPresent(!CONFIG.dryRun);

        tabResult = await ensureExpenseDetailTabActive(CONFIG.timeoutMs);
        tabReady = tabResult.ready;

        recoveryNote = tabReady
          ? "「経費精算」タブが一度消失しましたが、行の再クリックにより自動復旧しました"
          : "「経費精算」タブが消失し、再クリックによる復旧にも失敗しました";
      }

      if (!tabReady) {
        const reasonText = recoveryNote || `${CONFIG.timeoutMs / 1000}秒以内に「経費タイプ」の値を取得できなかったため、この明細をスキップしました`;
        logDiagnostics(`レポート${r + 1}-明細${i + 1}: ${reasonText}`, expenseRow);

        const record = buildErrorLogRecord(r, i, reportHeader, listRowData, effectiveKubun, taishoReason, reasonText);
        record["経費タイプ"] = expenseTypeTextFromList; // ★追加
        const dialogNote = buildSuppressedDialogNote(dialogCountBeforeLine);
        if (dialogNote) record["詳細"] = `${record["詳細"]} ／ ${dialogNote}`;
        logRecords.push(record);

        if (CONFIG.stopOnExpenseTypeTimeout) {
          return {
            aborted: `レポート${r + 1}・明細${i + 1}で「経費タイプ」の取得に${CONFIG.timeoutMs / 1000}秒以上かかったため、全処理を停止しました`,
          };
        }

        statusEl.textContent = `処理中: レポート ${r + 1}/${totalLabel}件目（${i + 1}/${targetLineCount}明細・タイムアウト）`;
        if (i < targetLineCount - 1) await sleep(400);
        continue;
      }

      const { ok: formReady, retried: formRetried } = await waitForGenuineFormUpdate(
        expenseRow,
        clickCell,
        prevSnapshot,
        i === 0
      );

      let result;
      if (!formReady) {
        const reasonText = formRetried
          ? "行選択後、再クリックしても前の明細から内容が変化しなかったため、誤入力防止のためスキップしました(要:Concur画面での目視確認)"
          : "明細フォームが表示されませんでした";
        logDiagnostics(`レポート${r + 1}-明細${i + 1}: ${reasonText}`, expenseRow);

        const selDiag = window.RyohiApp.extractor.captureRowSelectionDiagnostics(expenseRow, clickCell);
        console.warn(
          `【Concur旅費入力補助バッチ 行選択診断】レポート${r + 1}-明細${i + 1}: ${JSON.stringify(selDiag, null, 2)}`
        );

        result = {
          status: "エラー",
          detail: reasonText,
          saveStatus: "未保存",
          formDetails: {},
          plan: null,
          fieldDisplayValues: {},
        };
      } else {
        await waitForFormStable(3500, 500);
        result = await processOneExpenseLine(rulesBundle, effectiveKubun);
      }

      const record = buildResultLogRecord(r, i, reportHeader, listRowData, effectiveKubun, taishoReason, result);

      // ★追加: フォーム取得失敗などで result.formDetails が空だった場合、
      // ログの「経費タイプ」欄が空になってしまうため、一覧表示時点で取得した値で補完する。
      if (!record["経費タイプ"]) {
        record["経費タイプ"] = expenseTypeTextFromList;
      }

      const dialogNote = buildSuppressedDialogNote(dialogCountBeforeLine);
      const notes = [dialogNote, recoveryNote].filter(Boolean).join(" ／ ");
      if (notes) {
        record["詳細"] = record["詳細"] ? `${record["詳細"]} ／ ${notes}` : notes;
      }

      logRecords.push(record);

      statusEl.textContent = `処理中: レポート ${r + 1}/${totalLabel}件目（${i + 1}/${targetLineCount}明細）`;
      if (i < targetLineCount - 1) await sleep(400);
    }

    if (targetLineCount < leftRows.length) {
      const record = buildErrorLogRecord(
        r,
        targetLineCount,
        reportHeader,
        listRowData,
        effectiveKubun,
        taishoReason,
        `config.jsonのmaxExpenseLines(${CONFIG.maxExpenseLines})により未処理`
      );
      record["明細No"] = `${targetLineCount + 1}〜${leftRows.length}`;
      record["ステータス"] = "スキップ";
      logRecords.push(record);
    }

    const returned = await returnToSearchResults();
    if (!returned) {
      return { aborted: "検索結果一覧へ戻れませんでした" };
    }

    return { aborted: null };
  }

  function logProgressIfNeeded(processedReports, totalLabel, startTime) {
    if (CONFIG.progressLogIntervalReports <= 0) return;
    if (processedReports === 0 || processedReports % CONFIG.progressLogIntervalReports !== 0) return;

    const elapsedMs = Date.now() - startTime;
    const elapsedMin = (elapsedMs / 60000).toFixed(1);
    const avgMsPerReport = elapsedMs / processedReports;
    const avgSecPerReport = (avgMsPerReport / 1000).toFixed(1);

    let remainingEstimateText = "";
    if (typeof totalLabel === "number" && totalLabel > processedReports) {
      const remainingMs = avgMsPerReport * (totalLabel - processedReports);
      const remainingMin = (remainingMs / 60000).toFixed(1);
      remainingEstimateText = ` / 残り推定: 約${remainingMin}分`;
    }

    console.log(
      `%c【Concur旅費入力補助バッチ 進捗】${processedReports}件処理済 / 経過: ${elapsedMin}分 / 平均: ${avgSecPerReport}秒・件${remainingEstimateText}`,
      "color:#16a34a; font-weight:bold;"
    );
  }

   async function runBatchAssistant(rulesBundle, dirHandle, statusEl, selectedLimit) {
    // 実行開始時にコンソールをクリアし、前回実行時のログと混在しないようにする
    console.clear();
    console.log(
      "%c【Concur旅費入力補助バッチ】処理を開始します",
      "color:#2563eb; font-weight:bold; font-size:14px;"
    );

    const maxReportsLimit = selectedLimit > 0 ? selectedLimit : CONFIG.maxReports;
    const initialRows = getVisibleReportRows();
    if (initialRows.length === 0) {
      // ★変更: これは実行開始前の前提チェックであり、ユーザーがその場にいる想定のため
      // alertのまま残す(開始直後なので無人運用時の支障にはならない)。
      alert("検索結果の行が見つかりませんでした。検索結果一覧画面で実行してください。");
      return;
    }

    const colMap = getReportGridColumnMap();
    const baseTimestamp = buildTimestamp();
    let logRecords = [];
    let logPartNo = CONFIG.maxReportsPerLogFile > 0 ? 1 : null;
    let reportsInCurrentFile = 0;
    const savedFilenames = [];
    let processedReports = 0;
    let abortedReason = null;
    const totalLabel = maxReportsLimit > 0 ? maxReportsLimit : "全件";
    const startTime = Date.now();

    async function flushLogRecordsIfNeeded(force) {
      if (!dirHandle) return;
      const shouldFlushByReportCount =
        CONFIG.maxReportsPerLogFile > 0 && reportsInCurrentFile >= CONFIG.maxReportsPerLogFile;
      if (!shouldFlushByReportCount && !force) return;
      if (logRecords.length === 0) {
        reportsInCurrentFile = 0;
        return;
      }

      const filename = generateLogFilename(baseTimestamp, logPartNo);
      await writeLogRecordsToFile(dirHandle, filename, logRecords);
      savedFilenames.push(filename);

      console.log(
        `%c【Concur旅費入力補助バッチ】ログを書き出しました: ${filename}（${reportsInCurrentFile}レポート分・${logRecords.length}行）`,
        "color:#2563eb;"
      );

      logRecords = [];
      reportsInCurrentFile = 0;
      if (logPartNo !== null) logPartNo++;
    }

    try {
      try {
        pageLoop: while (true) {
          const currentRows = getVisibleReportRows();
          if (currentRows.length === 0) {
            abortedReason = "検索結果の行が見つかりませんでした(ページ切替後)";
            break pageLoop;
          }

          for (let localIndex = 0; localIndex < currentRows.length; localIndex++) {
            if (maxReportsLimit > 0 && processedReports >= maxReportsLimit) {
              break pageLoop;
            }

            const latestPageRows = getVisibleReportRows();
            const targetRow = latestPageRows[localIndex];
            if (!targetRow) {
              abortedReason = `レポート${processedReports + 1}件目の行が見つかりません`;
              break pageLoop;
            }

            const result = await processOneReport(
              processedReports,
              targetRow,
              colMap,
              rulesBundle,
              logRecords,
              statusEl,
              totalLabel
            );

            if (result.aborted) {
              abortedReason = result.aborted;
              break pageLoop;
            }

            processedReports++;
            reportsInCurrentFile++;

            await flushLogRecordsIfNeeded(false);

            logProgressIfNeeded(processedReports, typeof totalLabel === "number" ? totalLabel : null, startTime);

            if (
              CONFIG.restIntervalReports > 0 &&
              CONFIG.restDurationMs > 0 &&
              processedReports % CONFIG.restIntervalReports === 0 &&
              !(maxReportsLimit > 0 && processedReports >= maxReportsLimit)
            ) {
              console.log(
                `%c【Concur旅費入力補助バッチ】${processedReports}件処理したため ${CONFIG.restDurationMs}ms 小休止します`,
                "color:#a855f7;"
              );
              statusEl.textContent = `小休止中...（累計 ${processedReports}件処理済）`;
              await sleep(CONFIG.restDurationMs);
            }
          }

          if (maxReportsLimit > 0 && processedReports >= maxReportsLimit) {
            break pageLoop;
          }

          if (isNextPageDisabled()) {
            break pageLoop;
          }

          statusEl.textContent = `次ページへ移動中...（累計 ${processedReports}件処理済）`;
          const moved = await goToNextReportPage(CONFIG.timeoutMs);
          if (!moved) {
            abortedReason = `次ページへの切り替えに失敗しました（累計 ${processedReports}件処理済）`;
            break pageLoop;
          }
        }
      } catch (err) {
        console.error(
          `【Concur旅費入力補助バッチ】処理中に想定外のエラーが発生しました（累計 ${processedReports}件処理済）:`,
          err
        );
        logDiagnostics(`処理中に想定外のエラーが発生しました（累計 ${processedReports}件処理済）`);
        abortedReason = `想定外のエラー: ${err && err.message ? err.message : String(err)}`;
      }
    } finally {
      await flushLogRecordsIfNeeded(true);
    }

    const totalSuppressedDialogs = getSuppressedNativeDialogCount();
    const filenamesSummary = savedFilenames.length > 0 ? savedFilenames.join(", ") : "(保存なし)";
    const elapsedMin = ((Date.now() - startTime) / 60000).toFixed(1);

    // ★変更: 完了・中止をalert()で知らせていたのを、console.logへの記録のみに変更。
    // 「終業時に起動して帰る」運用を想定し、処理完了後に誰もいなくても
    // alertがJS実行をブロックし続けることがないようにする。
    // 結果はステータスパネルの文言とコンソールログ、CSVログで翌朝確認する想定。
    if (abortedReason) {
      statusEl.style.color = "#fca5a5";
      statusEl.textContent = `【中止】${abortedReason}`;
      console.error(
        `%c【Concur旅費入力補助バッチ】処理を中止しました。\n理由: ${abortedReason}\n\n累計処理: ${processedReports}件 / 経過: ${elapsedMin}分\n抑制したブラウザ標準ダイアログ: ${totalSuppressedDialogs}件\nログファイル: ${filenamesSummary}`,
        "color:#ef4444; font-weight:bold;"
      );
    } else {
      statusEl.style.color = "#86efac";
      statusEl.textContent = `完了！累計 ${processedReports}件処理`;
      console.log(
        `%c【Concur旅費入力補助バッチ】処理が完了しました。\n累計処理: ${processedReports}件 / 経過: ${elapsedMin}分\n抑制したブラウザ標準ダイアログ: ${totalSuppressedDialogs}件\nログファイル: ${filenamesSummary}\n${
          CONFIG.dryRun ? "※テストモードのため実際の保存は行っていません。" : "※保存を実行しました。"
        }`,
        "color:#16a34a; font-weight:bold;"
      );
    }
  }

  window.RyohiApp.batchRunner = { runBatchAssistant };
})();