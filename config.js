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

  function sanitizeStringArray(raw) {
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
    allKnownSourceCodes: sanitizeStringArray(injected.allKnownSourceCodes),
    // ★変更: excludedSourceCodes(ブラックリスト) → targetSourceCodes(ホワイトリスト)に戻す
    targetSourceCodes: sanitizeStringArray(injected.targetSourceCodes),
    targetExpenseTypePrefixes: sanitizeTargetExpenseTypePrefixes(injected.targetExpenseTypePrefixes),
    maxReportsPerLogFile:
      typeof injected.maxReportsPerLogFile === "number" && injected.maxReportsPerLogFile > 0
        ? Math.floor(injected.maxReportsPerLogFile)
        : 0,
    progressLogIntervalReports:
      typeof injected.progressLogIntervalReports === "number" && injected.progressLogIntervalReports > 0
        ? Math.floor(injected.progressLogIntervalReports)
        : 0,
    restIntervalReports:
      typeof injected.restIntervalReports === "number" && injected.restIntervalReports > 0
        ? Math.floor(injected.restIntervalReports)
        : 0,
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
    `  - targetSourceCodes(処理対象の財源コード): ${
      CONFIG.targetSourceCodes.length > 0 ? CONFIG.targetSourceCodes.join(", ") : "(未設定=全財源が対象)"
    }`
  );

  // ★変更: ホワイトリスト方式向けの表示に変更。
  // targetSourceCodesに入っているものが「アクティブ」、入っていないものが「未対応」として表示する。
  if (CONFIG.allKnownSourceCodes.length > 0) {
    const activeSourceCodes =
      CONFIG.targetSourceCodes.length > 0
        ? CONFIG.allKnownSourceCodes.filter((code) => CONFIG.targetSourceCodes.includes(code))
        : CONFIG.allKnownSourceCodes; // targetSourceCodesが空=全財源が対象

    const inactiveSourceCodes = CONFIG.allKnownSourceCodes.filter((code) => !activeSourceCodes.includes(code));

    const unknownTargetCodes = CONFIG.targetSourceCodes.filter(
      (code) => !CONFIG.allKnownSourceCodes.includes(code)
    );

    console.log(
      `  - allKnownSourceCodes(財源コード全体・${CONFIG.allKnownSourceCodes.length}件): ${CONFIG.allKnownSourceCodes.join(", ")}`
    );
    console.log(
      `%c  → 現在処理対象(アクティブ)の財源(${activeSourceCodes.length}件): ${
        activeSourceCodes.length > 0 ? activeSourceCodes.join(", ") : "(なし)"
      }`,
      "color:#16a34a; font-weight:bold;"
    );
    console.log(
      `%c  → まだ未対応の財源(${inactiveSourceCodes.length}件): ${
        inactiveSourceCodes.length > 0 ? inactiveSourceCodes.join(", ") : "(なし)"
      }`,
      "color:#dc2626;"
    );
    if (unknownTargetCodes.length > 0) {
      console.warn(
        `【Concur旅費入力補助バッチ】targetSourceCodesに、allKnownSourceCodesに存在しないコードが含まれています: ${unknownTargetCodes.join(
          ", "
        )}（入力ミスの可能性があります）`
      );
    }
  }

  console.log(
    `  - targetExpenseTypePrefixes(処理対象の経費タイプ先頭文字): ${
      CONFIG.targetExpenseTypePrefixes.length > 0
        ? CONFIG.targetExpenseTypePrefixes.join(", ")
        : "(未設定=先頭文字によるフィルタなし)"
    }`
  );
  console.log(
    `  - maxReportsPerLogFile(ログ分割単位・レポート件数基準): ${
      CONFIG.maxReportsPerLogFile > 0 ? CONFIG.maxReportsPerLogFile + "レポートごとに分割" : "分割なし(最後に1ファイル)"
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