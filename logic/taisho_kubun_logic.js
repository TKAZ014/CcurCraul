// ===================================================================
// 対象者区分 判定ロジック
// 「カスタム 07-職員番号・旅行者・相手先」列の括弧内コードから判定する
//   教職員等 : 8桁・数字のみ
//   学生     : 8桁・1,3,4文字目がアルファベットで、残り(2,5,6,7,8文字目)が数字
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

    // 学生: 8桁・1,3,4文字目がアルファベットで、残り(2,5,6,7,8文字目)が数字
    // 例: A1BC2345 → 1文字目A/3文字目B/4文字目C=英字、2,5,6,7,8文字目=数字
    if (/^[A-Za-z][0-9][A-Za-z]{2}[0-9]{4}$/.test(code)) {
      return { kubun: "学生・学外者", code, reason: "8桁(1,3,4桁目が英字)の学生コード" };
    }

    // 想定外パターン: 数字以外を含む場合は学生・学外者寄りと推定
    if (/[^0-9]/.test(code)) {
      return { kubun: "学生・学外者", code, reason: `想定外コード(英数字混在のため学生・学外者と推定): ${code}` };
    }

    return { kubun: null, code, reason: `未分類コード: ${code}` };
  };
})(); 