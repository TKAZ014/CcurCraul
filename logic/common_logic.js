// ===================================================================
// 判断ロジック共通ユーティリティ
// ===================================================================
(function () {
  window.ConcurLogic = window.ConcurLogic || {};

  // "(コード) 名称" 形式の文字列からコード部分だけを取り出す
  window.ConcurLogic.extractCode = function (text) {
    if (!text) return "";

    // 全角括弧(（）)を半角括弧( )に正規化してから抽出する
    const normalized = String(text).replace(/（/g, "(").replace(/）/g, ")");

    const match = normalized.match(/\(([^)]+)\)/);
    // 括弧内の値は前後の空白を除去してから比較に使う
    return match ? match[1].replace(/[\s\u00A0]+/g, "").trim() : normalized.trim();
  };

  // 税区分行(所管/経費区分系 or 財源/目的系)から、
  // 対象者区分に応じた税区分候補一覧(重複なし)を作る
  window.ConcurLogic.extractZeiCandidates = function (rows, taishoKubun) {
    const fieldName = (taishoKubun === "学生・学外者") ? "税_学外者学生" : "税_教職員等";
    const list = [];
    rows.forEach(r => {
      const val = String(r[fieldName] || "").trim();
      if (val && !list.some(c => c.name === val)) {
        list.push({ code: window.ConcurLogic.extractCode(val), name: val });
      }
    });
    return list;
  };
})();