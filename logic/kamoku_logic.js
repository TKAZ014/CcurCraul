// ===================================================================
// 勘定科目・形態別科目 判断ロジック（財源・国内外・目的 → 勘定科目/形態別科目）
// ★ 今後、ここの判断フローを変更する予定 ★
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};
  const extractCode = window.ConcurLogic.extractCode;

  function isWildcard(v) {
    return !v || String(v).trim() === "";
  }

  function matchCodeOrWildcard(ruleVal, screenCode) {
    if (isWildcard(ruleVal)) return true;
    return extractCode(ruleVal) === screenCode;
  }

  function matchExactOrWildcard(ruleVal, screenVal) {
    if (isWildcard(ruleVal)) return true;
    return String(ruleVal).trim() === String(screenVal).trim();
  }

  // 財源・国内外・目的から、rules_kamoku.json の該当行をすべて返す
  window.ConcurLogic.findKamokuRows = function (rules, org3Raw, custom9Raw, org4Raw) {
    const org3Code = extractCode(org3Raw);
    const org4Code = extractCode(org4Raw);
    const custom9Val = String(custom9Raw || "").trim();

    return rules.filter(r => {
      return matchCodeOrWildcard(r["財源"], org3Code) &&
             matchExactOrWildcard(r["国内/国外"], custom9Val) &&
             matchCodeOrWildcard(r["目的"], org4Code);
    });
  };

  // 該当行群から、勘定科目の候補一覧(重複なし)を作る
  window.ConcurLogic.extractKanjoCandidates = function (rows) {
    const list = [];
    rows.forEach(r => {
      const val = String(r["勘定科目"] || "").trim();
      if (val && !list.some(c => c.name === val)) {
        list.push({ code: extractCode(val), name: val });
      }
    });
    return list;
  };

  // 勘定科目が複数ある場合、「教職員等」を含むものを優先する（固定ロジック）
  window.ConcurLogic.narrowKanjoCandidatesByDefault = function (candidates) {
    if (candidates.length <= 1) return candidates;
    const filtered = candidates.filter(c => c.name.includes("教職員等"));
    return filtered.length > 0 ? filtered : candidates;
  };

  // ★追加: 勘定科目名に、指定した区分文字列(例:"研究")を
  // 半角カッコで囲んだ形(例:"(研究)")で含む候補だけに絞り込む。
  // config.jsonのkanjoPriorityBySourceと組み合わせて使う。
  // 一致するものが無ければ元の候補一覧をそのまま返す(絞り込み失敗時のフォールバック)。
  window.ConcurLogic.filterKanjoCandidatesByCategory = function (candidates, category) {
    if (!category || candidates.length <= 1) return candidates;
    const filtered = candidates.filter(c => c.name.includes(`(${category})`));
    return filtered.length > 0 ? filtered : candidates;
  };

  // 確定した勘定科目(コード)に対応する形態別科目候補一覧を作る
  // 戻り値: { candidates: [{code,name}], hasEmptyRow: boolean }
  window.ConcurLogic.extractKeitaibetsuCandidates = function (rows, kanjoCode) {
    const targetRows = rows.filter(r => extractCode(r["勘定科目"] || "") === kanjoCode);
    const list = [];
    let hasEmptyRow = false;

    targetRows.forEach(r => {
      const val = String(r["形態別科目"] || "").trim();
      if (!val) {
        hasEmptyRow = true;
        return;
      }
      if (!list.some(c => c.name === val)) {
        list.push({ code: extractCode(val), name: val });
      }
    });

    return { candidates: list, hasEmptyRow };
  };
})();