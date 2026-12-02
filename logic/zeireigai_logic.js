// ===================================================================
// 税区分（所管・経費区分）判断ロジック
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};
  const extractCode = window.ConcurLogic.extractCode;

  // 所管(コード完全一致) かつ 目的に経費区分の文字列を含む 行を抽出する
  window.ConcurLogic.findZeireigaiRows = function (rules, orgUnit2Raw, org4Raw) {
    const kanshoCode = extractCode(orgUnit2Raw);
    const mokutekiVal = String(org4Raw || "").trim();

    return rules.filter(r => {
      const ruleKanshoCode = extractCode(r["所管"] || "");
      const keihiKubun = String(r["経費区分"] || "").trim();
      if (!ruleKanshoCode || ruleKanshoCode !== kanshoCode) return false;
      if (!keihiKubun) return false;
      return mokutekiVal.includes(keihiKubun);
    });
  };
})();