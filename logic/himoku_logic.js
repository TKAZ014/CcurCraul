// ===================================================================
// 費目大分類 判断ロジック（経費タイプ → 費目大分類）
// ★ 比較は経費タイプ名称の先頭3文字で行う ★
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};

  window.ConcurLogic.judgeHimoku = function (rules, expenseTypeRaw) {
    const target = String(expenseTypeRaw || "").trim().slice(0, 3);
    if (!target) return "";

    const matched = rules.find(r => {
      const ruleName = String(r["経費タイプ名称"] || "").trim().slice(0, 3);
      return ruleName === target;
    });

    return matched ? String(matched["費目大分類"] || "").trim() : "";
  };
})();