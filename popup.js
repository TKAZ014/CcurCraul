// ===================================================================
// Popup UI イベントリスナー
// ===================================================================

document.getElementById('btn-prepare').addEventListener('click', () => {
  run('PREPARE');
});

document.getElementById('btn-all').addEventListener('click', () => {
  run('ALL');
});

async function run(mode) {
  try {
    // runAssistant は core.js で定義
    await runAssistant(mode);
  } catch (err) {
    alert("エラーが発生しました:\n" + err.message);
  }
  window.close();
}