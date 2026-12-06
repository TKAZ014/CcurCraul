// ===================================================================
// 対象者区分 判定ロジック
// 「カスタム 07-職員番号・旅行者・相手先」列の括弧内コードから判定する
//   教職員等 : 8桁・数字のみ
//   学生     : 8桁・ただし3,4桁目のいずれかに数字以外を含む
//   学外者   : 9桁・数字のみ（先頭0が多い）
// 学生・学外者は税区分判定上は同じ区分として扱う
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};

  window.ConcurLogic.classifyTaishoKubun = function (rawText) {
    const m = String(rawText || "").match(/\(([^)]+)\)/);
    const code = m ? m[1].trim() : "";

    if (!code) {
      return { kubun: null, code: "", reason: "コードが見つかりませんでした" };
    }

    // 学外者: 9桁・数字のみ
    if (/^[0-9]{9}$/.test(code)) {
      return { kubun: "学生・学外者", code, reason: "9桁数字(学外者)" };
    }

    // 教職員等: 8桁・数字のみ
    if (/^[0-9]{8}$/.test(code)) {
      return { kubun: "教職員等", code, reason: "8桁数字(教職員等)" };
    }

    // 学生: 8桁・3,4桁目のいずれかが数字以外
    if (code.length === 8) {
      const c3 = code.charAt(2);
      const c4 = code.charAt(3);
      if (/[^0-9]/.test(c3) || /[^0-9]/.test(c4)) {
        return { kubun: "学生・学外者", code, reason: "8桁(3,4桁目に英字等)の学生コード" };
      }
    }

    // 想定外パターン: 数字以外を含む場合は学生・学外者寄りと推定
    if (/[^0-9]/.test(code)) {
      return { kubun: "学生・学外者", code, reason: "想定外コード(英数字混在のため学生・学外者と推定)" };
    }

    return { kubun: null, code, reason: `未分類コード: ${code}` };
  };
})();