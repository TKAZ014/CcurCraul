// ===================================================================
// バックグラウンド処理
// キーボードショートカット（Ctrl+Shift+Z）で「３つとも入力補助」を
// ポップアップを開かずに直接実行するための待受
// ===================================================================
importScripts('core.js');

chrome.commands.onCommand.addListener((command) => {
  if (command === 'run-all-assist') {
    runAssistant('ALL').catch((err) => {
      console.error('【Concur入力補助】ショートカット実行中にエラーが発生しました:', err);
    });
  }
});