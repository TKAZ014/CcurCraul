// ===================================================================
// 税区分（財源・目的）判断ロジック
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};
  const extractCode = window.ConcurLogic.extractCode;

  // 財源・目的が両方コード一致する行を抽出する
  window.ConcurLogic.findKazeiRows = function (rules, org3Raw, org4Raw) {
    const org3Code = extractCode(org3Raw);
    const org4Code = extractCode(org4Raw);

    return rules.filter(r => {
      return extractCode(r["財源"] || "") === org3Code &&
             extractCode(r["目的"] || "") === org4Code;
    });
  };
})();