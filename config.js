// ==========================================
// config.js - 定数・外部設定の反映
// ==========================================
window.RyohiApp = window.RyohiApp || {};

(() => {
  const injected = window.ConcurBatchConfig || {};

  const ALLOWED_KANJO_CATEGORIES = ["教育", "研究", "診療", "支援", "一般"];
  function sanitizeKanjoPriorityBySource(raw) {
    const result = {};
    if (!raw || typeof raw !== "object") return result;

    Object.entries(raw).forEach(([sourceCode, category]) => {
      if (ALLOWED_KANJO_CATEGORIES.includes(category)) {
        result[String(sourceCode).trim()] = category;
      } else {
        console.warn(
          `【Concur旅費入力補助バッチ】config.jsonのkanjoPriorityBySource["${sourceCode}"]に指定された値「${category}」は無効です(許可値: ${ALLOWED_KANJO_CATEGORIES.join(
            "/"
          )})。この財源コードの優先設定は無視されます。`
        );
      }
    });

    return result;
  }

  function sanitizeExcludedSourceCodes(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((v) => String(v ?? "").trim())
      .filter((v) => v.length > 0);
  }

  function sanitizeTargetExpenseTypePrefixes(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((v) => String(v ?? "").trim().toUpperCase())
      .filter((v) => v.length > 0);
  }

  const CONFIG = {
    reportOpenAction: "click",
    backLinkSelector: "#reports-backlink",
    timeoutMs: 10000,
    maxReports:
      typeof injected.maxReports === "number" && injected.maxReports > 0
        ? Math.floor(injected.maxReports)
        : 3,
    maxExpenseLines:
      typeof injected.maxExpenseLines === "number" && injected.maxExpenseLines > 0
        ? Math.floor(injected.maxExpenseLines)
        : 0,
    dryRun: typeof injected.dryRun === "boolean" ? injected.dryRun : true,
    stopOnExpenseTypeTimeout:
      typeof injected.stopOnExpenseTypeTimeout === "boolean" ? injected.stopOnExpenseTypeTimeout : true,
    fallbackTaishoKubun: injected.fallbackTaishoKubun || "教職員等",
    noTaxCode: injected.noTaxCode || "91",
    kanjoPriorityBySource: sanitizeKanjoPriorityBySource(injected.kanjoPriorityBySource),
    excludedSourceCodes: sanitizeExcludedSourceCodes(injected.excludedSourceCodes),
    targetExpenseTypePrefixes: sanitizeTargetExpenseTypePrefixes(injected.targetExpenseTypePrefixes),
    maxLogRecordsPerFile:
      typeof injected.maxLogRecordsPerFile === "number" && injected.maxLogRecordsPerFile > 0
        ? Math.floor(injected.maxLogRecordsPerFile)
        : 0,
    progressLogIntervalReports:
      typeof injected.progressLogIntervalReports === "number" && injected.progressLogIntervalReports > 0
        ? Math.floor(injected.progressLogIntervalReports)
        : 0,
    // ★追加: レポート何件ごとに小休止を挟むか。0以下なら小休止なし。
    restIntervalReports:
      typeof injected.restIntervalReports === "number" && injected.restIntervalReports > 0
        ? Math.floor(injected.restIntervalReports)
        : 0,
    // ★追加: 小休止の時間(ミリ秒)。restIntervalReportsが0以下の場合は使用されない。
    restDurationMs:
      typeof injected.restDurationMs === "number" && injected.restDurationMs > 0
        ? Math.floor(injected.restDurationMs)
        : 0,
  };

  const REQUIRED_REPORT_HEADER_FIELDS = [
    "用務初日",
    "用務最終日",
    "出張の目的",
    "目的の用務",
    "出張地域(国内)",
    "出張地域(外国)",
    "用務先名称(住所)",
  ];

  const FALLBACK_FIELD_LABELS = {
    "CrnCode": "通貨",
    "OrgUnit1Name": "組織単位1",
    "OrgUnit2Name": "組織単位2",
    "OrgUnit3Name": "組織単位3",
    "OrgUnit4Name": "組織単位4",
    "OrgUnit5Name": "組織単位5",
    "Custom1Name": "カスタム1",
    "Custom2Name": "カスタム2",
    "Custom3Name": "カスタム3",
    "Custom4Name": "カスタム4",
    "Custom5Name": "カスタム5",
    "Custom6Name": "カスタム6",
    "Custom7Name": "カスタム7",
    "Custom8Name": "カスタム8",
    "Custom9Name": "カスタム9",
    "Custom10Name": "カスタム10",
    "Custom11Name": "カスタム11",
    "Custom12Name": "カスタム12",
    "Custom13Name": "カスタム13",
    "Custom14Name": "カスタム14",
    "Custom15Name": "カスタム15",
    "TransactionAmount": "取引金額",
    "ExpName": "経費タイプ",
  };

  console.log(
    "%c【Concur旅費入力補助バッチ】config.json 反映完了",
    "color:#2563eb; font-weight:bold;"
  );
  console.log(`  - maxReports(処理レポート上限件数): ${CONFIG.maxReports}`);
  console.log(
    `  - maxExpenseLines(1レポートあたりの処理明細上限): ${
      CONFIG.maxExpenseLines > 0 ? CONFIG.maxExpenseLines + "件" : "無制限"
    }`
  );
  console.log(
    `  - dryRun(テストモード): ${CONFIG.dryRun} ${
      CONFIG.dryRun
        ? "→ 保存ボタンは押さず、確認ダイアログは「いいえ」を選びます"
        : "→ 保存ボタンを実際に押し、確認ダイアログは「はい」を選びます"
    }`
  );
  console.log(
    `  - stopOnExpenseTypeTimeout(経費タイプ取得タイムアウト時の挙動): ${CONFIG.stopOnExpenseTypeTimeout} ${
      CONFIG.stopOnExpenseTypeTimeout
        ? "→ 全処理を即停止します"
        : "→ その明細だけスキップして続行します"
    }`
  );
  console.log(`  - fallbackTaishoKubun(対象者区分の既定値): ${CONFIG.fallbackTaishoKubun}`);
  console.log(`  - noTaxCode(不課税時の税区分コード): ${CONFIG.noTaxCode}`);
  console.log(
    `  - kanjoPriorityBySource(財源別の勘定科目優先区分): ${
      Object.keys(CONFIG.kanjoPriorityBySource).length > 0
        ? JSON.stringify(CONFIG.kanjoPriorityBySource)
        : "(未設定)"
    }`
  );
  console.log(
    `  - excludedSourceCodes(除外する財源コード): ${
      CONFIG.excludedSourceCodes.length > 0 ? CONFIG.excludedSourceCodes.join(", ") : "(未設定=全財源が対象)"
    }`
  );
  console.log(
    `  - targetExpenseTypePrefixes(処理対象の経費タイプ先頭文字): ${
      CONFIG.targetExpenseTypePrefixes.length > 0
        ? CONFIG.targetExpenseTypePrefixes.join(", ")
        : "(未設定=先頭文字によるフィルタなし)"
    }`
  );
  console.log(
    `  - maxLogRecordsPerFile(ログ分割単位): ${
      CONFIG.maxLogRecordsPerFile > 0 ? CONFIG.maxLogRecordsPerFile + "件ごとに分割" : "分割なし(最後に1ファイル)"
    }`
  );
  console.log(
    `  - progressLogIntervalReports(進捗ログ間隔): ${
      CONFIG.progressLogIntervalReports > 0 ? CONFIG.progressLogIntervalReports + "件ごと" : "出力なし"
    }`
  );
  console.log(
    `  - restIntervalReports/restDurationMs(小休止): ${
      CONFIG.restIntervalReports > 0
        ? `${CONFIG.restIntervalReports}件ごとに${CONFIG.restDurationMs}ms休止`
        : "小休止なし"
    }`
  );

  window.RyohiApp.config = { CONFIG, REQUIRED_REPORT_HEADER_FIELDS, FALLBACK_FIELD_LABELS };
})();