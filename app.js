(function () {
  'use strict';

  const E = window.FangdaiEngine;
  const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    });
  });

  function renderPrepay() {
    const res = E.comparePrepayment({
      remainingPrincipal: document.getElementById('pPrincipal').value,
      remainingMonths: document.getElementById('pMonths').value,
      annualRatePct: document.getElementById('pRate').value,
      prepayAmount: document.getElementById('pPrepay').value,
      penaltyFee: document.getElementById('pPenalty').value,
      method: document.getElementById('pMethod').value
    });
    const maxSaved = Math.max(1, res.shortenTerm.netSaved, res.reducePayment.netSaved);
    const wShort = Math.max(4, Math.round((Math.max(0, res.shortenTerm.netSaved) / maxSaved) * 100));
    const wRed = Math.max(4, Math.round((Math.max(0, res.reducePayment.netSaved) / maxSaved) * 100));
    const checklist = E.buildBankChecklist(res);

    document.getElementById('prepayResult').innerHTML = `
      <div class="verdict">
        推荐方案：${res.recommendedPlan === 'shorten_term' ? '方案 A · 缩短年限（月供不变）' : '方案 B · 减少月供'}，
        最高净省息 ¥${fmt(Math.max(res.shortenTerm.netSaved, res.reducePayment.netSaved))}
        （两方案相差 ¥${fmt(res.advantageDiff)}，等价年化收益约 ${res.equivAnnualYieldPct}%）
      </div>
      <div class="compare-grid">
        <div class="metric-box ${res.recommendedPlan === 'shorten_term' ? 'winner' : ''}">
          <div class="metric-title">方案 A · 缩短年限（月供不变）</div>
          <div class="metric-big">净省 ¥${fmt(res.shortenTerm.netSaved)}</div>
          <div class="metric-sub">缩减 ${res.shortenTerm.monthsSaved} 个月（剩 ${res.shortenTerm.newMonths} 期）<br/>首月月供 ¥${fmt(res.shortenTerm.firstMonthPayment)}</div>
        </div>
        <div class="metric-box ${res.recommendedPlan === 'reduce_payment' ? 'winner' : ''}">
          <div class="metric-title">方案 B · 减少月供（年限不变）</div>
          <div class="metric-big">净省 ¥${fmt(res.reducePayment.netSaved)}</div>
          <div class="metric-sub">每月少还 ¥${fmt(res.reducePayment.monthlySaved)}<br/>新首月月供 ¥${fmt(res.reducePayment.firstMonthPayment)}</div>
        </div>
      </div>
      <div class="bar-row">
        <div class="bar-label"><span>缩短年限净省息</span><span>¥${fmt(res.shortenTerm.netSaved)}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${wShort}%"></div></div>
      </div>
      <div class="bar-row">
        <div class="bar-label"><span>减少月供净省息</span><span>¥${fmt(res.reducePayment.netSaved)}</span></div>
        <div class="bar-track"><div class="bar-fill alt" style="width:${wRed}%"></div></div>
      </div>
      <div class="checklist" id="checklistBox"></div>
      <button type="button" class="ghost-btn" style="margin-top:8px" id="copyChecklistBtn">一键复制银行预约核对清单</button>
    `;
    document.getElementById('checklistBox').textContent = checklist;
    document.getElementById('copyChecklistBtn').addEventListener('click', () => {
      navigator.clipboard?.writeText(checklist);
      document.getElementById('copyChecklistBtn').textContent = '已复制到剪贴板';
    });
  }

  function renderLpr() {
    const res = E.calcLprRepricing({
      remainingPrincipal: document.getElementById('lPrincipal').value,
      remainingMonths: document.getElementById('lMonths').value,
      oldRatePct: document.getElementById('lOldRate').value,
      newRatePct: document.getElementById('lNewRate').value,
      method: document.getElementById('lMethod').value
    });
    document.getElementById('lprResult').innerHTML = `
      <div class="verdict">
        下调 ${res.rateDeltaBp} BP 后：每月少还 ¥${fmt(res.monthlyReduction)}，未来 12 个月立省 ¥${fmt(res.nextYearSaving)}！
      </div>
      <div class="compare-grid">
        <div class="metric-box">
          <div class="metric-title">重定价前月供</div>
          <div class="metric-big">¥${fmt(res.oldFirstPayment)}</div>
          <div class="metric-sub">重定价后：¥${fmt(res.newFirstPayment)}</div>
        </div>
        <div class="metric-box winner">
          <div class="metric-title">剩余全周期总省息</div>
          <div class="metric-big">¥${fmt(res.totalInterestSaved)}</div>
          <div class="metric-sub">首年减负：¥${fmt(res.nextYearSaving)}</div>
        </div>
      </div>
    `;
  }

  function renderCash() {
    const res = E.evaluateCashVsPrepay({
      cashAvailable: document.getElementById('cCash').value,
      monthlyExpense: document.getElementById('cExpense').value,
      loanRatePct: document.getElementById('cLoanRate').value,
      investYieldPct: document.getElementById('cYield').value,
      remainingPrincipal: document.getElementById('cRemain').value,
      emergencyMonths: document.getElementById('cMonths').value
    });
    const isWarn = res.decision !== 'prepay';
    document.getElementById('cashResult').innerHTML = `
      <div class="verdict ${isWarn ? 'warn' : ''}">${res.reason}</div>
      <div class="compare-grid">
        <div class="metric-box">
          <div class="metric-title">应急备用金红线</div>
          <div class="metric-big">¥${fmt(res.emergencyReserve)}</div>
          <div class="metric-sub">可动用闲钱：¥${fmt(res.investableCash)}</div>
        </div>
        <div class="metric-box ${!isWarn ? 'winner' : ''}">
          <div class="metric-title">建议提前还贷上限</div>
          <div class="metric-big">¥${fmt(res.recommendedPrepay)}</div>
          <div class="metric-sub">利率利差：${res.spreadPct}%</div>
        </div>
      </div>
    `;
  }

  function renderCombo() {
    const res = E.calcComboAndTransfer({
      commercialPrincipal: document.getElementById('mComP').value,
      commercialRatePct: document.getElementById('mComRate').value,
      fundPrincipal: document.getElementById('mFundP').value,
      fundRatePct: document.getElementById('mFundRate').value,
      remainingMonths: document.getElementById('mMonths').value,
      prepayAmount: document.getElementById('mPrepay').value,
      transferFee: document.getElementById('mFee').value
    });
    const t = res.transfer;
    document.getElementById('comboResult').innerHTML = `
      <div class="verdict">
        组合贷策略：${res.priorityTarget === 'commercial_first' ? '优先偿还商贷本金' : '优先偿还高利率侧'}，比错误顺序多省息 ¥${fmt(res.priorityAdvantage)}！
      </div>
      <div class="compare-grid">
        <div class="metric-box winner">
          <div class="metric-title">优先还商贷方案总利息</div>
          <div class="metric-big">¥${fmt(res.commercialFirstTotalInterest)}</div>
          <div class="metric-sub">优先还公积金总利息：¥${fmt(res.fundFirstTotalInterest)}</div>
        </div>
        <div class="metric-box ${t.worthwhile ? 'winner' : ''}">
          <div class="metric-title">「商转公」净省息</div>
          <div class="metric-big">¥${fmt(t.netSaved)}</div>
          <div class="metric-sub">月供少 ¥${fmt(t.monthlyPaymentSaved)} ｜ 约 ${t.paybackMonths ?? '-'} 个月回本</div>
        </div>
      </div>
    `;
  }

  document.getElementById('loadSampleBtn').addEventListener('click', () => {
    document.getElementById('pPrincipal').value = 1200000;
    document.getElementById('pMonths').value = 240;
    document.getElementById('pRate').value = 3.6;
    document.getElementById('pPrepay').value = 200000;
    document.getElementById('pPenalty').value = 0;
    renderPrepay();
  });

  document.getElementById('calcPrepayBtn').addEventListener('click', renderPrepay);
  document.getElementById('calcLprBtn').addEventListener('click', renderLpr);
  document.getElementById('calcCashBtn').addEventListener('click', renderCash);
  document.getElementById('calcComboBtn').addEventListener('click', renderCombo);

  renderPrepay();
  renderLpr();
  renderCash();
  renderCombo();
})();
