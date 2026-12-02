// ===================================================================
// 形態別科目 判断ロジック（勘定科目 → 形態別科目）
// ★ 今後、ここだけを編集すれば判断条件を変更できます ★
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};

  /**
   * @param {Array} rules  rules_kanjo_to_keitaibetsu.json の rules 配列
   * @param {string} accountCode 勘定科目コード
   * @returns {Array} 候補リスト [{code, name}, ...]
   */
  window.ConcurLogic.judgeKeitaibetsu = function (rules, accountCode) {
    if (!accountCode) return [];

    const matched = rules.filter(r => {
      const cond = r.conditions || {};
      return String(cond.Custom12Code || "").trim() === accountCode;
    });

    return window.ConcurLogic.buildCandidates(matched);
  };
})();