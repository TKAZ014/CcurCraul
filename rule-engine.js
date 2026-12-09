// ===================================================================
// rule-engine.js
// 入力補助拡張のALLモード判定ロジックを「完全自動」に書き換えたもの。
// 候補が複数ある場合はモーダルで聞かず、先頭候補を自動選択し
// log.autoSelections に記録する。
// ===================================================================
window.RyohiApp = window.RyohiApp || {};

(() => {
  const { CONFIG } = window.RyohiApp.config;

  function decideAssistantPlan(formDetails, taishoKubun, rulesBundle) {
    const log = { autoSelections: [] };
    const NO_TAX_CODE = CONFIG.noTaxCode;

    const expenseTypeRaw = formDetails["経費タイプ"] || "";

    // ★追加: config.jsonのtargetExpenseTypePrefixesによる経費タイプ先頭文字フィルタ。
    // 配列が空の場合はフィルタなし(全ての経費タイプが対象)。
    // 配列に値がある場合、経費タイプの先頭1文字がそのいずれかと一致しなければ対象外とする。
    if (CONFIG.targetExpenseTypePrefixes.length > 0) {
      const expenseTypePrefix = String(expenseTypeRaw || "").trim().charAt(0).toUpperCase();
      const isTargetPrefix = CONFIG.targetExpenseTypePrefixes.includes(expenseTypePrefix);
      if (!isTargetPrefix) {
        return {
          skip: true,
          error: false,
          reason: `経費タイプの先頭文字(${expenseTypePrefix || "(空)"})がconfig.jsonのtargetExpenseTypePrefixes(${CONFIG.targetExpenseTypePrefixes.join(
            ", "
          )})に含まれないため対象外（経費タイプ: ${expenseTypeRaw || "(空)"}）`,
        };
      }
    }

    const himokuDaibunrui = window.ConcurLogic.judgeHimoku(rulesBundle.himoku.rules, expenseTypeRaw);

    if (himokuDaibunrui !== "旅費") {
      return {
        skip: true,
        error: false,
        reason: `費目大分類が「旅費」ではないため対象外（経費タイプ: ${expenseTypeRaw || "(空)"}）`,
      };
    }

    const org3Raw = formDetails["財源"] || "";
    const custom9Raw = formDetails["国内/国外"] || formDetails["国内／国外"] || "";
    const org4Raw = formDetails["目的"] || "";
    const orgUnit2Raw = formDetails["所管"] || "";

    if (CONFIG.excludedSourceCodes.length > 0) {
      const org3Code = window.ConcurLogic.extractCode(org3Raw);
      const isExcludedSource = CONFIG.excludedSourceCodes.includes(org3Code);
      if (isExcludedSource) {
        return {
          skip: true,
          error: false,
          reason: `財源(${org3Code || "(空)"})がconfig.jsonのexcludedSourceCodes(${CONFIG.excludedSourceCodes.join(
            ", "
          )})に含まれるため対象外（財源: ${org3Raw || "(空)"}）`,
        };
      }
    }

    const kamokuRows = window.ConcurLogic.findKamokuRows(rulesBundle.kamoku.rules, org3Raw, custom9Raw, org4Raw);
    const kanjoCandidates = window.ConcurLogic.extractKanjoCandidates(kamokuRows);

    if (kanjoCandidates.length === 0) {
      return {
        skip: true,
        error: true,
        reason: `勘定科目ルール未検出（財源:${org3Raw || "(空)"} / 国内外:${custom9Raw || "(空)"} / 目的:${org4Raw || "(空)"}）`,
      };
    }

    let kanjoCode, kanjoDisplay;
    if (kanjoCandidates.length === 1) {
      kanjoCode = kanjoCandidates[0].code;
      kanjoDisplay = kanjoCandidates[0].name;
    } else {
      const org3Code = window.ConcurLogic.extractCode(org3Raw);
      const priorityCategory = CONFIG.kanjoPriorityBySource[org3Code];

      let narrowed = kanjoCandidates;
      let appliedPriorityCategory = false;

      if (priorityCategory) {
        const filteredByCategory = window.ConcurLogic.filterKanjoCandidatesByCategory(
          kanjoCandidates,
          priorityCategory
        );
        if (filteredByCategory.length < kanjoCandidates.length) {
          narrowed = filteredByCategory;
          appliedPriorityCategory = true;
        }
      }

      if (!appliedPriorityCategory) {
        narrowed = window.ConcurLogic.narrowKanjoCandidatesByDefault(kanjoCandidates);
      }

      kanjoCode = narrowed[0].code;
      kanjoDisplay = narrowed[0].name;

      if (appliedPriorityCategory) {
        log.autoSelections.push(
          `勘定科目:財源(${org3Code})のconfig優先設定「${priorityCategory}」により候補${kanjoCandidates.length}件中「${kanjoDisplay}」を自動選択`
        );
      }
      if (narrowed.length > 1) {
        log.autoSelections.push(`勘定科目:候補${narrowed.length}件中「${kanjoDisplay}」を自動選択`);
      }
    }

    const keitaiResult = window.ConcurLogic.extractKeitaibetsuCandidates(kamokuRows, kanjoCode);
    let keitaiCode = null;
    if (keitaiResult.candidates.length === 1 && !keitaiResult.hasEmptyRow) {
      keitaiCode = keitaiResult.candidates[0].code;
    } else if (keitaiResult.candidates.length >= 1) {
      keitaiCode = keitaiResult.candidates[0].code;
      if (keitaiResult.candidates.length > 1 || keitaiResult.hasEmptyRow) {
        log.autoSelections.push(
          `形態別科目:候補${keitaiResult.candidates.length}件(空行${keitaiResult.hasEmptyRow ? "あり" : "なし"})中「${keitaiResult.candidates[0].name}」を自動選択`
        );
      }
    }

    let zeiCode = null;
    const isFukazei = window.ConcurLogic.judgeFukazei(rulesBundle.fukazei.rules, org3Raw, custom9Raw);
    if (isFukazei) {
      zeiCode = NO_TAX_CODE;
    } else {
      const zeireigaiRows = window.ConcurLogic.findZeireigaiRows(rulesBundle.zeireigai.rules, orgUnit2Raw, org4Raw);
      const zeireigaiCandidates = window.ConcurLogic.extractZeiCandidates(zeireigaiRows, taishoKubun);

      if (zeireigaiCandidates.length >= 1) {
        zeiCode = zeireigaiCandidates[0].code;
        if (zeireigaiCandidates.length > 1) {
          log.autoSelections.push(`税区分(税外):候補${zeireigaiCandidates.length}件中「${zeireigaiCandidates[0].name}」を自動選択`);
        }
      } else {
        const kazeiRows = window.ConcurLogic.findKazeiRows(rulesBundle.kazei.rules, org3Raw, org4Raw);
        const kazeiCandidates = window.ConcurLogic.extractZeiCandidates(kazeiRows, taishoKubun);
        if (kazeiCandidates.length >= 1) {
          zeiCode = kazeiCandidates[0].code;
          if (kazeiCandidates.length > 1) {
            log.autoSelections.push(`税区分(課税):候補${kazeiCandidates.length}件中「${kazeiCandidates[0].name}」を自動選択`);
          }
        } else {
          return {
            skip: true,
            error: true,
            reason: `税区分ルール未検出（財源:${org3Raw || "(空)"} / 所管:${orgUnit2Raw || "(空)"} / 目的:${org4Raw || "(空)"}）`,
          };
        }
      }
    }

    return { skip: false, kanjoCode, kanjoDisplay, keitaiCode, zeiCode, log };
  }

  window.RyohiApp.ruleEngine = { decideAssistantPlan };
})();