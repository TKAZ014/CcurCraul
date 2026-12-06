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
    // ★追加: 1レポートあたりに処理する明細件数の上限。0または未指定なら無制限。
    maxExpenseLines:
      typeof injected.maxExpenseLines === "number" && injected.maxExpenseLines > 0
        ? Math.floor(injected.maxExpenseLines)
        : 0,
    dryRun: typeof injected.dryRun === "boolean" ? injected.dryRun : true,
    fallbackTaishoKubun: injected.fallbackTaishoKubun || "教職員等",
    noTaxCode: injected.noTaxCode || "91",
  };

  // extractor.js が参照する項目（旅費データ収集アプリと同じ内容）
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

  // ★変更: 実行時にも設定内容と意味が分かるよう、見やすく整形してログ出力する
  console.log(
    "%c【Concur旅費入力補助バッチ】config.json 反映完了",
    "color:#2563eb; font-weight:bold;"
  );
  console.log(
    `  - maxReports(処理レポート上限件数): ${CONFIG.maxReports}`
  );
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
  console.log(
    `  - fallbackTaishoKubun(対象者区分の既定値): ${CONFIG.fallbackTaishoKubun}`
  );
  console.log(
    `  - noTaxCode(不課税時の税区分コード): ${CONFIG.noTaxCode}`
  );

  window.RyohiApp.config = { CONFIG, REQUIRED_REPORT_HEADER_FIELDS, FALLBACK_FIELD_LABELS };
})();