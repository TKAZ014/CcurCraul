// ===================================================================
// 不課税 判断ロジック（財源 または 国内/国外 のOR条件）
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};
  const extractCode = window.ConcurLogic.extractCode;

  // 配列内の各条件オブジェクトはOR、オブジェクト内の各キーもOR。
  // いずれか一つでも一致すれば不課税と判定する。
  window.ConcurLogic.judgeFukazei = function (rules, org3Raw, custom9Raw) {
    const org3Code = extractCode(org3Raw);
    const custom9Val = String(custom9Raw || "").trim();

    return rules.some(cond => {
      let hit = false;

      if (Array.isArray(cond["財源"]) && cond["財源"].length > 0) {
        if (cond["財源"].some(v => extractCode(v) === org3Code)) hit = true;
      }

      if (cond["国内/国外"] && String(cond["国内/国外"]).trim() !== "") {
        if (String(cond["国内/国外"]).trim() === custom9Val) hit = true;
      }

      return hit;
    });
  };
})();