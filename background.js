// ==========================================
// background.js - アイコンクリックで起動
// ルールJSON・config.jsonを読み込んでページへ注入
// ==========================================
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;

  try {
    // ★追加: 何よりも先に、ページ側(メインワールド)のalert/confirmを無効化する。
    // Concur自身が呼び出すネイティブダイアログは、表示された瞬間に
    // ページの全JS実行(このあと注入する拡張機能のコードも含む)を停止させてしまうため、
    // 他の処理より前に必ず実行しておく必要がある。
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      files: ["alert-override.js"],
    });

    const configResp = await fetch(chrome.runtime.getURL("config.json"));
    const configData = await configResp.json();

    async function fetchRuleArray(fileName) {
      const res = await fetch(chrome.runtime.getURL(fileName));
      if (!res.ok) throw new Error(fileName + " の読み込みに失敗しました");
      const data = await res.json();
      return { fileName, rules: Array.isArray(data) ? data : (data.rules || []) };
    }

    const rulesBundle = {
      himoku: await fetchRuleArray("rules/rules_himoku.json"),
      kamoku: await fetchRuleArray("rules/rules_kamoku.json"),
      fukazei: await fetchRuleArray("rules/rules_fukazei.json"),
      zeireigai: await fetchRuleArray("rules/rules_zeireigai.json"),
      kazei: await fetchRuleArray("rules/rules_kazei.json"),
    };

    // config / rulesBundle をページのグローバルへ先行注入
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (cfg, rules) => {
        window.ConcurBatchConfig = cfg;
        window.RyohiApp = window.RyohiApp || {};
        window.RyohiApp.rulesBundle = rules;
      },
      args: [configData, rulesBundle],
    });

    // 依存関係順にスクリプトを注入
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: [
        "config.js",
        "dom-utils.js",
        "extractor.js",
        "logic/common_logic.js",
        "logic/himoku_logic.js",
        "logic/kamoku_logic.js",
        "logic/fukazei_logic.js",
        "logic/zeireigai_logic.js",
        "logic/kazei_logic.js",
        "logic/taisho_kubun_logic.js",
        "rule-engine.js",
        "input-engine.js",
        "batch-runner.js",
        "ui-panel.js",
      ],
    });
  } catch (err) {
    console.error("【Concur旅費入力補助バッチ】起動エラー:", err);
  }
});