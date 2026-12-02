// ===================================================================
// 判断ロジック共通ユーティリティ
// ページコンテキストに window.ConcurLogic として公開される
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};

  // "(コード) 名称" 形式の文字列からコード部分だけを取り出す
  window.ConcurLogic.extractCode = function (text) {
    if (!text) return "";
    const match = String(text).match(/\(([^)]+)\)/);
    return match ? match[1].trim() : String(text).trim();
  };

  // ルール配列(matchedRules)から、画面に表示する候補リストを作る
  window.ConcurLogic.buildCandidates = function (matchedRules) {
    const candidates = [];
    matchedRules.forEach(rule => {
      (rule.targets || []).forEach(t => {
        const codeVal = String(t.code || "").trim();
        const textVal = String(t.displayText || t.name || "").trim();
        if (codeVal !== "" || textVal !== "") {
          const uniqueKey = codeVal || textVal;
          if (!candidates.some(c => (c.code || c.name) === uniqueKey)) {
            candidates.push({ code: codeVal, name: textVal || codeVal });
          }
        }
      });
    });
    return candidates;
  };
})();