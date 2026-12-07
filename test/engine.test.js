const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

test('calcSchedule computes exact equal_installment PMT and total interest', () => {
  const s = E.calcSchedule(1000000, 3.6, 240, 'equal_installment');
  assert.equal(s.months, 240);
  // Standard formula: 1,000,000 * 0.003 * 1.003^240 / (1.003^240 - 1) ≈ 5851.11
  assert.ok(Math.abs(s.firstMonthPayment - 5851.11) < 0.05);
  assert.ok(Math.abs(s.totalInterest - 404265.72) < 5);
});

test('calcSchedule computes equal_principal first and last month payment', () => {
  const s = E.calcSchedule(1200000, 3.6, 240, 'equal_principal');
  // Monthly principal = 5000, Month 1 interest = 1,200,000 * 0.003 = 3600 => 8600
  assert.equal(s.firstMonthPayment, 8600);
  // Month 240 interest = 5000 * 0.003 = 15 => 5015
  assert.equal(s.lastMonthPayment, 5015);
  assert.equal(s.totalInterest, 433800);
});

test('comparePrepayment shows shorten_term saves strictly more interest than reduce_payment', () => {
  const cmp = E.comparePrepayment({
    remainingPrincipal: 1200000,
    remainingMonths: 240,
    annualRatePct: 3.6,
    prepayAmount: 200000,
    penaltyFee: 1000,
    method: 'equal_installment'
  });
  assert.equal(cmp.recommendedPlan, 'shorten_term');
  assert.ok(cmp.shortenTerm.monthsSaved >= 40);
  assert.ok(cmp.shortenTerm.netSaved > cmp.reducePayment.netSaved);
  assert.ok(cmp.advantageDiff > 30000);
});

test('calcLprRepricing measures monthly reduction and 12-month savings', () => {
  const lpr = E.calcLprRepricing({
    remainingPrincipal: 1000000,
    remainingMonths: 240,
    oldRatePct: 4.2,
    newRatePct: 3.3,
    method: 'equal_installment'
  });
  assert.equal(lpr.rateDeltaBp, 90);
  assert.ok(lpr.monthlyReduction > 450 && lpr.monthlyReduction < 520);
  assert.ok(Math.abs(lpr.nextYearSaving - lpr.monthlyReduction * 12) < 1);
  assert.ok(lpr.totalInterestSaved > 100000);
});

test('evaluateCashVsPrepay protects emergency buffer and checks yield spread', () => {
  const lowCash = E.evaluateCashVsPrepay({
    cashAvailable: 60000,
    monthlyExpense: 15000,
    loanRatePct: 3.6,
    investYieldPct: 2.2,
    remainingPrincipal: 1000000,
    emergencyMonths: 6
  });
  assert.equal(lowCash.decision, 'hold_emergency');
  assert.equal(lowCash.recommendedPrepay, 0);

  const goodCash = E.evaluateCashVsPrepay({
    cashAvailable: 300000,
    monthlyExpense: 15000,
    loanRatePct: 3.6,
    investYieldPct: 2.2,
    remainingPrincipal: 1000000,
    emergencyMonths: 6
  });
  assert.equal(goodCash.decision, 'prepay');
  assert.equal(goodCash.recommendedPrepay, 210000);
});

test('calcComboAndTransfer favors commercial_first and calculates transfer payback', () => {
  const combo = E.calcComboAndTransfer({
    commercialPrincipal: 800000,
    commercialRatePct: 3.9,
    fundPrincipal: 500000,
    fundRatePct: 2.85,
    remainingMonths: 240,
    prepayAmount: 200000,
    transferFee: 10000
  });
  assert.equal(combo.priorityTarget, 'commercial_first');
  assert.ok(combo.priorityAdvantage > 20000);
  assert.equal(combo.transfer.worthwhile, true);
  assert.ok(combo.transfer.paybackMonths > 10 && combo.transfer.paybackMonths < 40);
  const checklist = E.buildBankChecklist({ recommendedPlan: 'shorten_term', prepayAmount: 200000, penaltyFee: 0 });
  assert.ok(checklist.includes('提前还贷'));
});
