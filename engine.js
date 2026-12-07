(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.FangdaiEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function toNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback ?? 0);
  }

  /**
   * Calculate exact amortization schedule for equal_installment (等额本息) or equal_principal (等额本金).
   * @param {number} principal
   * @param {number} annualRatePct
   * @param {number} months
   * @param {'equal_installment'|'equal_principal'} [method='equal_installment']
   */
  function calcSchedule(principal, annualRatePct, months, method) {
    const P = Math.max(0, toNum(principal));
    const r = Math.max(0, toNum(annualRatePct)) / 100 / 12;
    const n = Math.max(0, Math.round(toNum(months)));
    const mode = method === 'equal_principal' ? 'equal_principal' : 'equal_installment';

    if (P <= 0 || n <= 0) {
      return {
        method: mode,
        principal: 0,
        months: 0,
        firstMonthPayment: 0,
        lastMonthPayment: 0,
        totalInterest: 0,
        totalPayment: 0,
        schedule: []
      };
    }

    const schedule = [];
    let balance = P;
    let totalInterest = 0;

    if (mode === 'equal_installment') {
      const pmt = r === 0 ? P / n : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
      for (let m = 1; m <= n; m++) {
        const interest = balance * r;
        const principalPart = m === n ? balance : Math.min(balance, pmt - interest);
        const payment = principalPart + interest;
        balance = Math.max(0, balance - principalPart);
        totalInterest += interest;
        schedule.push({
          month: m,
          payment: round2(payment),
          principal: round2(principalPart),
          interest: round2(interest),
          remainingPrincipal: round2(balance)
        });
      }
    } else {
      const fixedPrincipal = P / n;
      for (let m = 1; m <= n; m++) {
        const interest = balance * r;
        const principalPart = m === n ? balance : fixedPrincipal;
        const payment = principalPart + interest;
        balance = Math.max(0, balance - principalPart);
        totalInterest += interest;
        schedule.push({
          month: m,
          payment: round2(payment),
          principal: round2(principalPart),
          interest: round2(interest),
          remainingPrincipal: round2(balance)
        });
      }
    }

    return {
      method: mode,
      principal: round2(P),
      months: n,
      firstMonthPayment: schedule[0].payment,
      lastMonthPayment: schedule[schedule.length - 1].payment,
      totalInterest: round2(totalInterest),
      totalPayment: round2(P + totalInterest),
      schedule
    };
  }

  /**
   * Simulate shortening the term while keeping monthly payment (equal_installment)
   * or monthly principal slice (equal_principal) fixed after prepaying.
   */
  function simulateShortenTerm(newPrincipal, annualRatePct, origMonths, origMonthlyTarget, method) {
    const r = Math.max(0, toNum(annualRatePct)) / 100 / 12;
    if (newPrincipal <= 0) {
      return { months: 0, totalInterest: 0, firstMonthPayment: 0 };
    }
    let balance = newPrincipal;
    let totalInterest = 0;
    let months = 0;
    let firstPay = 0;
    const maxCap = Math.max(origMonths, 1) + 24;

    while (balance > 0.005 && months < maxCap) {
      months += 1;
      const interest = balance * r;
      let principalPart;
      if (method === 'equal_principal') {
        principalPart = Math.min(balance, origMonthlyTarget);
      } else {
        const minPrincipal = Math.max(0, origMonthlyTarget - interest);
        if (minPrincipal <= 0) {
          // Edge guard if payment barely covers interest
          principalPart = balance;
        } else {
          principalPart = Math.min(balance, minPrincipal);
        }
      }
      const payment = principalPart + interest;
      if (months === 1) firstPay = payment;
      totalInterest += interest;
      balance = Math.max(0, balance - principalPart);
    }

    return {
      months,
      totalInterest: round2(totalInterest),
      firstMonthPayment: round2(firstPay)
    };
  }

  /**
   * Compare Plan A (缩短年限 / 月供不变) vs Plan B (减少月供 / 年限不变).
   */
  function comparePrepayment(params) {
    const remainingPrincipal = Math.max(0, toNum(params.remainingPrincipal));
    const remainingMonths = Math.max(1, Math.round(toNum(params.remainingMonths, 1)));
    const annualRatePct = Math.max(0, toNum(params.annualRatePct));
    const prepayAmount = Math.max(0, Math.min(remainingPrincipal, toNum(params.prepayAmount)));
    const penaltyFee = Math.max(0, toNum(params.penaltyFee));
    const method = params.method === 'equal_principal' ? 'equal_principal' : 'equal_installment';

    const baseline = calcSchedule(remainingPrincipal, annualRatePct, remainingMonths, method);
    const newPrincipal = round2(Math.max(0, remainingPrincipal - prepayAmount));

    const origTarget =
      method === 'equal_principal'
        ? remainingPrincipal / remainingMonths
        : baseline.firstMonthPayment;

    const shortenSim = simulateShortenTerm(newPrincipal, annualRatePct, remainingMonths, origTarget, method);
    const shortenMonthsSaved = Math.max(0, remainingMonths - shortenSim.months);
    const shortenGrossSaved = round2(baseline.totalInterest - shortenSim.totalInterest);
    const shortenNetSaved = round2(shortenGrossSaved - penaltyFee);

    const reduceSched = calcSchedule(newPrincipal, annualRatePct, remainingMonths, method);
    const reduceMonthlyDelta = round2(baseline.firstMonthPayment - reduceSched.firstMonthPayment);
    const reduceGrossSaved = round2(baseline.totalInterest - reduceSched.totalInterest);
    const reduceNetSaved = round2(reduceGrossSaved - penaltyFee);

    const advantageDiff = round2(shortenNetSaved - reduceNetSaved);
    const recommendedPlan =
      prepayAmount <= 0
        ? 'none'
        : shortenNetSaved >= reduceNetSaved
        ? 'shorten_term'
        : 'reduce_payment';

    const avgYears = Math.max(0.5, remainingMonths / 24);
    const equivAnnualYieldPct =
      prepayAmount > 0 ? round2((Math.max(shortenNetSaved, reduceNetSaved) / prepayAmount / avgYears) * 100) : 0;

    return {
      method,
      prepayAmount: round2(prepayAmount),
      penaltyFee: round2(penaltyFee),
      newPrincipal,
      baseline: {
        months: baseline.months,
        firstMonthPayment: baseline.firstMonthPayment,
        totalInterest: baseline.totalInterest
      },
      shortenTerm: {
        newMonths: shortenSim.months,
        monthsSaved: shortenMonthsSaved,
        firstMonthPayment: shortenSim.firstMonthPayment,
        newTotalInterest: shortenSim.totalInterest,
        grossInterestSaved: shortenGrossSaved,
        netSaved: shortenNetSaved
      },
      reducePayment: {
        newMonths: remainingMonths,
        firstMonthPayment: reduceSched.firstMonthPayment,
        monthlySaved: reduceMonthlyDelta,
        newTotalInterest: reduceSched.totalInterest,
        grossInterestSaved: reduceGrossSaved,
        netSaved: reduceNetSaved
      },
      recommendedPlan,
      advantageDiff: round2(Math.abs(advantageDiff)),
      equivAnnualYieldPct
    };
  }

  /**
   * Calculate LPR repricing impact (e.g. Jan 1 reset from oldRatePct to newRatePct).
   */
  function calcLprRepricing(params) {
    const P = Math.max(0, toNum(params.remainingPrincipal));
    const n = Math.max(1, Math.round(toNum(params.remainingMonths, 1)));
    const oldRate = Math.max(0, toNum(params.oldRatePct));
    const newRate = Math.max(0, toNum(params.newRatePct));
    const method = params.method === 'equal_principal' ? 'equal_principal' : 'equal_installment';

    const oldSched = calcSchedule(P, oldRate, n, method);
    const newSched = calcSchedule(P, newRate, n, method);

    const first12Months = Math.min(12, n);
    let oldYear1 = 0;
    let newYear1 = 0;
    for (let i = 0; i < first12Months; i++) {
      oldYear1 += oldSched.schedule[i].payment;
      newYear1 += newSched.schedule[i].payment;
    }

    return {
      method,
      rateDeltaBp: Math.round((oldRate - newRate) * 100),
      oldFirstPayment: oldSched.firstMonthPayment,
      newFirstPayment: newSched.firstMonthPayment,
      monthlyReduction: round2(oldSched.firstMonthPayment - newSched.firstMonthPayment),
      nextYearSaving: round2(oldYear1 - newYear1),
      totalInterestSaved: round2(oldSched.totalInterest - newSched.totalInterest)
    };
  }

  /**
   * Decide whether spare cash should go to prepayment or stay in emergency fund / yield assets.
   */
  function evaluateCashVsPrepay(params) {
    const cashAvailable = Math.max(0, toNum(params.cashAvailable));
    const monthlyExpense = Math.max(0, toNum(params.monthlyExpense));
    const emergencyMonths = Math.max(1, toNum(params.emergencyMonths, 6));
    const loanRatePct = Math.max(0, toNum(params.loanRatePct));
    const investYieldPct = Math.max(0, toNum(params.investYieldPct));
    const remainingPrincipal = Math.max(0, toNum(params.remainingPrincipal));

    const emergencyReserve = round2(monthlyExpense * emergencyMonths);
    const investableCash = round2(Math.max(0, cashAvailable - emergencyReserve));
    const spreadPct = round2(loanRatePct - investYieldPct);

    let decision = 'prepay';
    let recommendedPrepay = Math.min(investableCash, remainingPrincipal);
    let reason = '';

    if (investableCash <= 0) {
      decision = 'hold_emergency';
      recommendedPrepay = 0;
      reason = `现金不足 ${emergencyMonths} 个月家庭刚性备用金红线（需留足 ¥${emergencyReserve.toLocaleString('en-US')}），严禁掏空流动性提前还贷。`;
    } else if (investYieldPct >= loanRatePct) {
      decision = 'invest_instead';
      recommendedPrepay = 0;
      reason = `稳健理财收益率（${investYieldPct}%）不低于当前房贷利率（${loanRatePct}%），扣除 ${emergencyMonths} 个月备用金后的 ¥${investableCash.toLocaleString('en-US')} 建议优先配置稳健资产。`;
    } else {
      decision = 'prepay';
      recommendedPrepay = round2(Math.min(investableCash, remainingPrincipal));
      reason = `预留 ${emergencyMonths} 个月应急金（¥${emergencyReserve.toLocaleString('en-US')}）后，可安全拿出 ¥${recommendedPrepay.toLocaleString('en-US')} 提前还贷，等价锁定 ${loanRatePct}% 无风险税后收益（高出理财 ${spreadPct}%）。`;
    }

    return {
      emergencyReserve,
      investableCash,
      spreadPct,
      decision,
      recommendedPrepay,
      reason
    };
  }

  /**
   * Compare paying commercial loan vs provident fund first in a combo loan, and calculate transfer payback.
   */
  function calcComboAndTransfer(params) {
    const comP = Math.max(0, toNum(params.commercialPrincipal));
    const comRate = Math.max(0, toNum(params.commercialRatePct));
    const fundP = Math.max(0, toNum(params.fundPrincipal));
    const fundRate = Math.max(0, toNum(params.fundRatePct));
    const months = Math.max(1, Math.round(toNum(params.remainingMonths, 1)));
    const prepay = Math.max(0, toNum(params.prepayAmount));
    const transferFee = Math.max(0, toNum(params.transferFee));

    // Scenario 1: Prepay commercial first (overflow to fund if prepay > comP)
    const payCom = Math.min(comP, prepay);
    const payFundOverflow = Math.min(fundP, Math.max(0, prepay - payCom));
    const sc1TotalInterest = round2(
      calcSchedule(comP - payCom, comRate, months, 'equal_installment').totalInterest +
        calcSchedule(fundP - payFundOverflow, fundRate, months, 'equal_installment').totalInterest
    );

    // Scenario 2: Prepay fund first (overflow to commercial if prepay > fundP)
    const payFund = Math.min(fundP, prepay);
    const payComOverflow = Math.min(comP, Math.max(0, prepay - payFund));
    const sc2TotalInterest = round2(
      calcSchedule(comP - payComOverflow, comRate, months, 'equal_installment').totalInterest +
        calcSchedule(fundP - payFund, fundRate, months, 'equal_installment').totalInterest
    );

    const priorityTarget = comRate >= fundRate ? 'commercial_first' : 'fund_first';
    const priorityAdvantage = round2(Math.abs(sc2TotalInterest - sc1TotalInterest));

    // Commercial-to-Fund transfer evaluation on commercialPrincipal
    const oldComSched = calcSchedule(comP, comRate, months, 'equal_installment');
    const convertedSched = calcSchedule(comP, fundRate, months, 'equal_installment');
    const grossTransferSaved = round2(oldComSched.totalInterest - convertedSched.totalInterest);
    const netTransferSaved = round2(grossTransferSaved - transferFee);
    const monthlySaved = round2(oldComSched.firstMonthPayment - convertedSched.firstMonthPayment);
    const paybackMonths = monthlySaved > 0 ? Math.ceil(transferFee / monthlySaved) : null;

    return {
      priorityTarget,
      commercialFirstTotalInterest: sc1TotalInterest,
      fundFirstTotalInterest: sc2TotalInterest,
      priorityAdvantage,
      transfer: {
        monthlyPaymentSaved: monthlySaved,
        grossInterestSaved: grossTransferSaved,
        transferFee: round2(transferFee),
        netSaved: netTransferSaved,
        paybackMonths,
        worthwhile: netTransferSaved > 0 && comRate > fundRate
      }
    };
  }

  function buildBankChecklist(summary) {
    const planLabel =
      summary?.recommendedPlan === 'shorten_term'
        ? '缩短年限（月供不变，省息最多）'
        : summary?.recommendedPlan === 'reduce_payment'
        ? '减少月供（减轻每月现金流压力）'
        : '先留足应急金暂缓还贷';
    const lines = [
      '【银行提前还贷预约与避坑核对清单】',
      `1. 拟还本金：¥${Number(summary?.prepayAmount || 0).toLocaleString('en-US')}｜建议方案：${planLabel}`,
      `2. 核对合同违约金条款：确认放贷银行满 1 年（或约定周期）后是否免违约金，当前已扣减违约金 ¥${Number(summary?.penaltyFee || 0).toLocaleString('en-US')}`,
      '3. 扣款日避坑：尽量避开原定每月还款日前后 3 个工作日扣款，防止银行系统锁单导致跨月多算利息',
      '4. 组合贷顺序：若商贷利率高于公积金利率，务必明确要求「仅冲减商业贷款本金」',
      '5. 凭据留存：扣款成功后立即在手机银行截图保存《最新还款计划表》与剩余本金明细'
    ];
    return lines.join('\n');
  }

  return {
    calcSchedule,
    comparePrepayment,
    calcLprRepricing,
    evaluateCashVsPrepay,
    calcComboAndTransfer,
    buildBankChecklist
  };
});
