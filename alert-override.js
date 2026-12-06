// ==========================================
// alert-override.js (メインワールドで実行)
// ページ自身(Concur)が呼び出すネイティブの alert()/confirm() を無効化し、
// 処理がブロックされるのを防ぐ。検出内容はCustomEventで拡張機能側へ通知する。
// ==========================================
(() => {
  if (window.__ryohiAppNativeDialogOverridden) return;
  window.__ryohiAppNativeDialogOverridden = true;

  window.alert = function (message) {
    try {
      document.dispatchEvent(
        new CustomEvent("ryohiapp:native-alert-suppressed", {
          detail: { message: String(message), time: new Date().toISOString() },
        })
      );
    } catch (e) {
      /* no-op */
    }
    console.warn("【Concur旅費入力補助バッチ】ページ側のalert()を検出し、表示を抑制しました:", message);
    // 元のalertは呼び出さない(呼ぶとJS実行が完全に止まってしまうため)
  };

  window.confirm = function (message) {
    try {
      document.dispatchEvent(
        new CustomEvent("ryohiapp:native-confirm-suppressed", {
          detail: { message: String(message), time: new Date().toISOString() },
        })
      );
    } catch (e) {
      /* no-op */
    }
    console.warn("【Concur旅費入力補助バッチ】ページ側のconfirm()を検出し、自動的にOKとして応答しました:", message);
    return true; // 処理継続を優先し、OKを選んだことにする
  };
})();