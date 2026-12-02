// ===================================================================
// 勘定科目 判断ロジック（財源・目的 → 勘定科目）
// ★ 今後、ここだけを編集すれば判断条件を変更できます ★
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};

  /**
   * @param {Array} rules  rules_zaigen_to_kanjo.json の rules 配列
   * @param {string} org3Code 財源コード
   * @param {string} org4Code 目的コード
   * @returns {Array} 候補リスト [{code, name}, ...]
   */
  window.ConcurLogic.judgeKanjo = function (rules, org3Code, org4Code) {
    if (!org3Code || !org4Code) return [];

    const matched = rules.filter(r => {
      const cond = r.conditions || {};
      return String(cond.OrgUnit3Code || "").trim() === org3Code &&
             String(cond.OrgUnit4Code || "").trim() === org4Code;
    });

    return window.ConcurLogic.buildCandidates(matched);
  };
})();