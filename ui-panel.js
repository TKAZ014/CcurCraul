// ===================================================================
// ui-panel.js - 操作パネルUI
// ===================================================================
(() => {
  const existingPanel = document.getElementById("concur-batch-panel");
  if (existingPanel) {
    existingPanel.style.outline = "3px solid #38bdf8";
    setTimeout(() => (existingPanel.style.outline = "none"), 600);
    return;
  }

  const { CONFIG } = window.RyohiApp.config;
  const { runBatchAssistant } = window.RyohiApp.batchRunner;
  const rulesBundle = window.RyohiApp.rulesBundle;

  const LIMIT_OPTIONS = [1, 2, 3, 5, 10, 25, 50, 100, 200, 500, 750, 1000];

  const panel = document.createElement("div");
  panel.id = "concur-batch-panel";
  panel.style.cssText = `
    position: fixed; top: 20px; right: 20px; z-index: 2147483647;
    background: #1e293b; color: #fff; padding: 14px 18px; border-radius: 8px;
    box-shadow: 0 4px 15px rgba(0,0,0,0.3); font-family: sans-serif; font-size: 14px;
    display: flex; align-items: center; gap: 12px;
  `;

  const statusText = document.createElement("span");
  statusText.textContent = CONFIG.dryRun
    ? "【Concur旅費入力補助バッチ】テストモード(未保存)"
    : "【Concur旅費入力補助バッチ】本番モード(保存あり)";
  statusText.style.color = CONFIG.dryRun ? "#fbbf24" : "#86efac";
  statusText.style.fontWeight = "bold";

  const limitWrap = document.createElement("label");
  limitWrap.style.cssText = `
    display: inline-flex; align-items: center; gap: 6px; background: #334155;
    color: #f8fafc; padding: 5px 10px; border-radius: 5px; font-size: 13px; font-weight: bold;
  `;
  limitWrap.textContent = "上限:";

  const limitSelect = document.createElement("select");
  limitSelect.style.cssText = `
    background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 4px;
    padding: 3px 8px; font-size: 13px; font-weight: bold; cursor: pointer;
  `;
  LIMIT_OPTIONS.forEach((num) => {
    const opt = document.createElement("option");
    opt.value = String(num);
    opt.textContent = `${num}件`;
    limitSelect.appendChild(opt);
  });
  limitSelect.value = String(CONFIG.maxReports);
  limitWrap.appendChild(limitSelect);

  const startBtn = document.createElement("button");
  startBtn.textContent = "フォルダを選んで実行開始";
  startBtn.style.cssText = `
    background: #2563eb; color: #fff; border: none; padding: 8px 14px;
    border-radius: 5px; font-weight: bold; cursor: pointer;
  `;

  startBtn.onclick = async () => {
    try {
      if (!window.showDirectoryPicker) {
        alert("お使いのブラウザはフォルダ選択に対応していません。");
        return;
      }
      const dirHandle = await window.showDirectoryPicker({ mode: "readwrite", startIn: "downloads" });
      const selectedLimit = Number(limitSelect.value) || CONFIG.maxReports;

      limitSelect.disabled = true;
      startBtn.disabled = true;
      startBtn.style.background = "#64748b";
      startBtn.textContent = "実行中...";

      await runBatchAssistant(rulesBundle, dirHandle, statusText, selectedLimit);

      limitSelect.disabled = false;
      startBtn.disabled = false;
      startBtn.style.background = "#2563eb";
      startBtn.textContent = "再実行する";
    } catch (err) {
      limitSelect.disabled = false;
      startBtn.disabled = false;
      startBtn.style.background = "#2563eb";
      startBtn.textContent = "フォルダを選んで実行開始";
      if (err.name !== "AbortError") {
        console.error("開始エラー:", err);
        alert("フォルダの選択または実行に失敗しました。");
      }
    }
  };

  const closeBtn = document.createElement("button");
  closeBtn.textContent = "×";
  closeBtn.style.cssText = `background: transparent; color: #94a3b8; border: none; font-size: 18px; cursor: pointer; padding: 0 4px;`;
  closeBtn.onclick = () => panel.remove();

  panel.appendChild(statusText);
  panel.appendChild(limitWrap);
  panel.appendChild(startBtn);
  panel.appendChild(closeBtn);
  document.body.appendChild(panel);
})();