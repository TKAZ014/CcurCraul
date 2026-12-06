// ==========================================
// config.js - 定数・外部設定の反映
// ==========================================
window.RyohiApp = window.RyohiApp || {};

(() => {
  const injected = window.ConcurBatchConfig || {};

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
    // ★追加: 「経費タイプ」が10秒以内に取得できない場合、
    // true: バッチ全体を即座に停止する / false: その明細だけスキップして続行する
    stopOnExpenseTypeTimeout:
      typeof injected.stopOnExpenseTypeTimeout === "boolean" ? injected.stopOnExpenseTypeTimeout : true,
    fallbackTaishoKubun: injected.fallbackTaishoKubun || "教職員等",
    noTaxCode: injected.noTaxCode || "91",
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
    `【Concur旅費入力補助バッチ】config反映完了: maxReports=${CONFIG.maxReports}, maxExpenseLines=${
      CONFIG.maxExpenseLines > 0 ? CONFIG.maxExpenseLines : "無制限"
    }, dryRun=${CONFIG.dryRun}, stopOnExpenseTypeTimeout=${CONFIG.stopOnExpenseTypeTimeout}`
  );

  window.RyohiApp.config = { CONFIG, REQUIRED_REPORT_HEADER_FIELDS, FALLBACK_FIELD_LABELS };
})();