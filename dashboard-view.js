(() => {
  "use strict";

  const elements = {
    report: document.getElementById("report"),
    error: document.getElementById("load-error"),
    emptyReport: document.getElementById("empty-report"),
    meta: document.getElementById("snapshot-meta"),
    sampleBadge: document.getElementById("sample-badge"),
    snapshotDate: document.getElementById("snapshot-date"),
    frequencies: document.querySelectorAll("[data-frequency]"),
    period: document.getElementById("period"),
    agentFilter: document.getElementById("agent-filter"),
    agent: document.getElementById("agent"),
    agentBasis: document.getElementById("agent-basis"),
    periodStatus: document.getElementById("period-status"),
    periodContent: document.getElementById("period-content"),
    comparison: document.getElementById("comparison"),
    currency: document.getElementById("currency"),
    metrics: document.getElementById("metrics"),
    analysis: document.getElementById("period-analysis"),
    analysisTitle: document.getElementById("period-analysis-title"),
    analysisButtons: document.querySelectorAll("[data-analysis]"),
    analysisMetrics: document.getElementById("period-analysis-metrics"),
    analysisNote: document.getElementById("period-analysis-note"),
    distribution: document.getElementById("analysis-distribution"),
    distributionTitle: document.getElementById("analysis-distribution-title"),
    chartDescription: document.getElementById("analysis-chart-description"),
    chartButtons: document.querySelectorAll("[data-chart]"),
    distributionContent: document.getElementById("analysis-distribution-content"),
    trendContent: document.getElementById("analysis-trend-content"),
    distributionPlot: document.getElementById("analysis-plot"),
    distributionQuartiles: document.getElementById("analysis-quartiles"),
    rankingTitle: document.getElementById("ranking-title"),
    rankingLabel: document.getElementById("ranking-label"),
    rankingHead: document.getElementById("ranking-head"),
    ranking: document.getElementById("ranking"),
    rankingPageSize: document.getElementById("ranking-page-size"),
    rankingPagination: document.getElementById("ranking-pagination"),
    rankingPageStatus: document.getElementById("ranking-page-status"),
    rankingPrevious: document.getElementById("ranking-previous"),
    rankingNext: document.getElementById("ranking-next")
  };
  const metrics = [
    { key: "machineCount", label: "機台數量", unit: "count" },
    { key: "totalIn", label: "總收入" },
    { key: "totalOut", label: "總支出" },
    { key: "grossNet", label: "淨利潤" }
  ];
  const analysisOptions = {
    totalIn: { label: "收入", code: "Total In", positiveLabel: "有實際收入" },
    totalOut: { label: "支出", code: "Total Out", positiveLabel: "有支出機台" },
    grossNet: { label: "淨利", code: "Gross Net", positiveLabel: "獲利機台" }
  };
  const locale = "zh-TW";
  const { fromSnapshot, compareMetric, summarizePeriodMetric, isFullMonth, filterPeriodByAgent, summarizeTrend } = window.MachineProfitReport;
  const { loadPeriod, loadAgents } = window.MachineProfitSnapshots;
  const { renderTrend } = window.MachineProfitTrend;
  const snapshot = window.MACHINE_PROFIT_SNAPSHOT;
  const report = fromSnapshot(snapshot, locale);
  const isMachineRanking = report.rankingLevel === "machine";
  const rankingMetrics = isMachineRanking ? metrics.filter(metric => metric.unit !== "count") : metrics;
  const percentage = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero"
  });
  let frequency = "week";
  let analysisKey = "totalIn";
  let chartMode = "distribution";
  let sortKey = "grossNet";
  let sortDirection = -1;
  let rankedRows = [];
  let rankingPage = 0;
  let activeComparison;
  let periodRequest = 0;
  let chartRequest = 0;
  let formats;
  const agentScope = new Map();
  const machineOwners = new Map();

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function periodLabel(period, frequency) {
    if (frequency === "month") {
      const [year, month] = period.start.split("-");
      const label = `${year} 年 ${Number(month)} 月`;
      const date = value => value.slice(5).replaceAll("-", "/");
      return isFullMonth(period) ? label : `${label}（${date(period.start)}–${date(period.end)}）`;
    }
    const start = period.start.replaceAll("-", "/");
    const sameYear = period.end.slice(0, 4) === period.start.slice(0, 4);
    const end = sameYear ? period.end.slice(5) : period.end;
    return `${start}–${end.replaceAll("-", "/")}`;
  }

  function addFigures(container, metric, value, previous, missingLabel = "上期無紀錄") {
    const isCount = metric.unit === "count";
    const format = (isCount ? formats.count : formats.money).format;
    const signed = (isCount ? formats.signedCount : formats.signedMoney).format;
    const countUnit = isCount ? " 台" : "";
    container.append(element("strong", format(value) + countUnit, "number"));
    const comparison = compareMetric(value, previous);
    if (!comparison) {
      container.append(element("span", missingLabel, "detail"));
      return;
    }
    const { delta, rate } = comparison;
    const ratio = rate === null ? "" : `（${percentage.format(rate)}）`;
    const change = element("span", `增減 ${signed(delta)}${countUnit}${ratio}`, "detail change");
    if (delta !== 0) {
      change.dataset.tone = delta > 0 ? "positive" : "negative";
    }
    container.append(
      element("span", `上期 ${format(previous)}${countUnit}`, "detail"),
      change
    );
  }

  function renderCards(current, previous, missingLabel) {
    elements.metrics.replaceChildren(...metrics.map(metric => {
      const card = element("article", undefined, "metric");
      card.append(element("h3", metric.label));
      addFigures(card, metric, current.totals[metric.key], previous?.totals[metric.key], missingLabel);
      return card;
    }));
  }

  function renderAnalysis({ current, previous, missingLabel }) {
    elements.analysis.hidden = false;
    const { label, code, positiveLabel } = analysisOptions[analysisKey];
    const isGrossNet = analysisKey === "grossNet";
    const intervalLabel = frequency === "week" ? "週" : (missingLabel ? "期" : "月");
    elements.analysisTitle.textContent = `${label}分析（${code}）`;
    for (const button of elements.analysisButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.analysis === analysisKey));
    }

    const stats = summarizePeriodMetric(current, report.rankingLevel, analysisKey);
    const previousStats = previous && summarizePeriodMetric(previous, report.rankingLevel, analysisKey);
    const count = formats.count.format;
    const secondCount = isGrossNet
      ? { label: "虧損機台", value: stats?.negative, previousValue: previousStats?.negative, count: true, compare: true }
      : {
        label: `整${intervalLabel}零${label}（明細）`,
        value: stats?.zero,
        previousValue: previousStats?.zero,
        count: true,
        compare: true
      };
    if (stats && isGrossNet) {
      secondCount.detail = `明細列出的零淨利機台 ${count(stats.zero)} 台`;
    }
    const cards = [
      { label: positiveLabel, value: stats?.positive, previousValue: previousStats?.positive, count: true, compare: true },
      secondCount,
      { label: `平均日${label}／台`, value: stats?.average, previousValue: previousStats?.average, compare: true },
      { label: `排除偏差值後平均日${label}／台`, value: stats?.adjustedAverage, previousValue: previousStats?.adjustedAverage, compare: true },
      { label: "常規中位數（每日／台）", value: stats?.distribution?.median, previousValue: previousStats?.distribution?.median, compare: true },
      { label: "高端最大偏差值", value: stats?.highOutlier, tailCount: stats?.highCount }
    ];
    elements.analysisMetrics.replaceChildren(...cards.map(({ label, value, previousValue, count, compare, detail, tailCount }) => {
      const card = element("article", undefined, "metric");
      card.append(element("h3", label));
      if (compare && value != null) {
        addFigures(card, { unit: count ? "count" : "money" }, value, previousValue ?? undefined, missingLabel);
      } else {
        const format = count ? formats.count : formats.money;
        const hasTail = stats?.distribution && tailCount !== undefined;
        const empty = hasTail ? "無" : "—";
        const text = value == null ? empty : format.format(value) + (count ? " 台" : "");
        card.append(element("strong", text, "number"));
        if (hasTail) card.append(element("span", `${formats.count.format(tailCount)} 台`, "detail"));
      }
      if (detail) card.append(element("span", detail, "detail"));
      return card;
    }));

    if (!stats) {
      elements.analysisNote.textContent = `本${intervalLabel}缺少可用的逐台${label}資料。`;
    } else if (!stats.distribution) {
      elements.analysisNote.textContent = `本${intervalLabel}沒有可納入${label}分布的機台。`;
    } else {
      const basis = isGrossNet ? "納入明細中的所有機台，包含虧損和淨利為零的機台。" : `只納入${label}大於 0 的機台。`;
      elements.analysisNote.textContent = `${basis}逐台以本${intervalLabel}金額除以 ${stats.days} 天，偏差值採 1.5 倍四分位距（IQR）。`;
    }
    if (stats) {
      elements.analysisNote.textContent += " 台數以已匯入的交班明細為準。";
    }
    renderAnalysisChart(stats?.distribution, label);
  }

  async function renderAnalysisChart(distribution, label) {
    const request = ++chartRequest;
    const comparison = activeComparison;
    const trend = chartMode === "trend";
    elements.distribution.hidden = false;
    for (const button of elements.chartButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.chart === chartMode));
    }
    elements.distributionContent.hidden = trend;
    elements.trendContent.hidden = !trend;
    const chartStatus = text => element("p", text, "muted");
    if (!trend) {
      elements.distributionTitle.textContent = `每台日${label}分布`;
      elements.chartDescription.textContent = "箱體涵蓋中間 50% 的機台，直線標示中位數，圓點標示偏差值。";
      elements.distributionContent.hidden = !distribution;
      if (distribution) renderDistribution(distribution);
      return;
    }

    const mode = frequency;
    const metric = analysisKey;
    const interval = mode === "week" ? "週" : "月";
    elements.distributionTitle.textContent = `各機台${label}加總分布趨勢`;
    elements.chartDescription.textContent = `每根 K 棒代表一${interval}的逐台加總分布，納入有交班紀錄的機台（含金額為 0）。實體為非偏差值範圍，影線標示極端偏差值。每台平均較上期增加為綠、減少為紅。`;
    elements.trendContent.replaceChildren(chartStatus("正在載入趨勢資料…"));
    const history = report.periods[mode].slice(Number(elements.period.value)).reverse();
    const lsids = agentScope.get(elements.agent.value);
    try {
      const periods = await Promise.all(history.map(loadPeriod));
      if (request !== chartRequest || comparison !== activeComparison) return;
      const series = summarizeTrend(periods, mode, report.rankingLevel, metric, lsids);
      renderTrend(elements.trendContent, series, {
        element,
        format: formats.money.format,
        formatSigned: formats.signedMoney.format,
        formatRate: percentage.format,
        periodLabel: period => periodLabel(period, mode),
        shortLabel: period => mode === "week"
          ? period.start.slice(5).replace("-", "/")
          : `${Number(period.start.slice(5, 7))} 月`
      });
    } catch {
      if (request === chartRequest && comparison === activeComparison) {
        elements.trendContent.replaceChildren(chartStatus("無法載入趨勢資料，請重新載入頁面再試。"));
      }
    }
  }

  function renderDistribution(distribution) {

    const { firstQuartile, median, thirdQuartile, lowerWhisker, upperWhisker, minimum, maximum, outliers } = distribution;
    const lowerBound = Math.min(minimum, 0);
    const upperBound = Math.max(maximum, 0);
    const targetStep = ((upperBound - lowerBound) || 1) / 4;
    const magnitude = 10 ** Math.floor(Math.log10(targetStep));
    const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(value => value >= targetStep);
    const firstTick = Math.floor(lowerBound / step);
    const lastTick = Math.ceil(upperBound / step);
    const steps = Math.max(1, lastTick - firstTick);
    const axisMinimum = firstTick * step;
    const percentOfAxis = value => `${100 * (value / (steps * step))}%`;
    const axisFormat = new Intl.NumberFormat(locale, { maximumSignificantDigits: 3 });

    const tooltip = element("span", undefined, "box-tooltip");
    tooltip.hidden = true;
    tooltip.setAttribute("aria-hidden", "true");
    let activeMark;

    function showTooltip(item, label) {
      activeMark = item;
      tooltip.textContent = label;
      tooltip.hidden = false;
      const plot = elements.distributionPlot.getBoundingClientRect();
      const target = item.getBoundingClientRect();
      const halfWidth = tooltip.offsetWidth / 2;
      const center = target.left + target.width / 2 - plot.left;
      tooltip.style.left = `${Math.max(0, Math.min(center - halfWidth, plot.width - 2 * halfWidth))}px`;
    }

    function hideTooltip(item) {
      if (activeMark === item) tooltip.hidden = true;
    }

    function mark(tag, className, start, end) {
      const item = element(tag, undefined, className);
      item.style.left = percentOfAxis(start - axisMinimum);
      if (end !== undefined) item.style.width = percentOfAxis(end - start);
      return item;
    }

    function tooltipMark(className, label, start, end) {
      const item = mark("button", className, start, end);
      item.type = "button";
      item.setAttribute("aria-label", label);
      item.addEventListener("pointerenter", () => showTooltip(item, label));
      item.addEventListener("pointerleave", event => {
        if (event.pointerType !== "mouse" || document.activeElement !== item) hideTooltip(item);
      });
      item.addEventListener("focus", () => showTooltip(item, label));
      item.addEventListener("blur", () => hideTooltip(item));
      item.addEventListener("click", () => showTooltip(item, label));
      item.addEventListener("keydown", event => {
        if (event.key === "Escape") hideTooltip(item);
      });
      return item;
    }

    const money = formats.money.format;
    const points = outliers.map(value => tooltipMark("box-outlier", `偏差值 ${money(value)}`, value));
    const ticks = Array.from({ length: steps + 1 }, (_, index) => {
      const value = (firstTick + index) * step;
      const tick = mark("span", "box-tick", value);
      tick.setAttribute("aria-hidden", "true");
      tick.textContent = axisFormat.format(value);
      return tick;
    });
    elements.distributionPlot.replaceChildren(
      tooltipMark("box-whisker", `非偏差值範圍 ${money(lowerWhisker)}～${money(upperWhisker)}`, lowerWhisker, upperWhisker),
      tooltipMark("box-quartiles", `第 25 百分位 ${money(firstQuartile)} · 第 75 百分位 ${money(thirdQuartile)}`, firstQuartile, thirdQuartile),
      tooltipMark("box-median", `中位數 ${money(median)}`, median),
      ...points, ...ticks, tooltip
    );

    const quartiles = [["第 25 百分位", firstQuartile], ["中位數", median], ["第 75 百分位", thirdQuartile]];
    elements.distributionQuartiles.replaceChildren(...quartiles.map(([label, value]) => {
      const group = element("div");
      group.append(element("dt", label), element("dd", formats.money.format(value)));
      return group;
    }));
  }

  function selectedComparison() {
    return report.getComparison(frequency, Number(elements.period.value));
  }

  function buildRankingHead() {
    for (const { key, label } of rankingMetrics) {
      const heading = element("th");
      heading.scope = "col";
      const button = element("button", label);
      button.type = "button";
      button.dataset.sort = key;
      const icon = element("span");
      icon.setAttribute("aria-hidden", "true");
      button.append(icon);
      button.addEventListener("click", () => {
        sortDirection = sortKey === key ? -sortDirection : -1;
        sortKey = key;
        if (activeComparison) renderRanking(activeComparison);
      });
      heading.append(button);
      elements.rankingHead.append(heading);
    }
  }

  function renderRanking(comparison) {
    for (const button of elements.rankingHead.querySelectorAll("[data-sort]")) {
      const heading = button.closest("th");
      const icon = button.querySelector("span");
      if (button.dataset.sort === sortKey) {
        heading.setAttribute("aria-sort", sortDirection < 0 ? "descending" : "ascending");
        icon.textContent = sortDirection < 0 ? "↓" : "↑";
      } else {
        heading.removeAttribute("aria-sort");
        icon.textContent = "↕";
      }
    }

    rankedRows = report.rankRows(comparison, sortKey, sortDirection);
    rankingPage = 0;
    renderRankingPage();
  }

  function renderRankingPage() {
    const total = rankedRows.length;
    const pageSize = Number(elements.rankingPageSize.value);
    const pageCount = Math.ceil(total / pageSize);
    elements.rankingPagination.hidden = total === 0;
    elements.rankingPageSize.disabled = total === 0;
    if (total === 0) {
      const row = element("tr");
      const cell = element("td", isMachineRanking ? "本期沒有機台資料" : "本期沒有機型資料");
      cell.colSpan = rankingMetrics.length + 1;
      row.append(cell);
      elements.ranking.replaceChildren(row);
      return;
    }

    rankingPage = Math.max(0, Math.min(rankingPage, pageCount - 1));
    const start = rankingPage * pageSize;
    const end = Math.min(start + pageSize, total);
    elements.rankingPrevious.disabled = rankingPage === 0;
    elements.rankingNext.disabled = rankingPage === pageCount - 1;
    const count = formats.count.format;
    elements.rankingPageStatus.textContent =
      `第 ${count(start + 1)}–${count(end)} 筆，共 ${count(total)} 筆（第 ${count(rankingPage + 1)} / ${count(pageCount)} 頁）`;

    elements.ranking.replaceChildren(...rankedRows.slice(start, end).map(({ name, values, previous }, index) => {
      const row = element("tr");
      const heading = element("th");
      heading.scope = "row";
      const identity = element("span", undefined, "ranking-identity");
      const label = element("span", name);
      if (machineOwners.size) {
        const owner = machineOwners.get(values.id) ?? "未標記代理";
        label.append(element("span", owner, "detail machine-owner"));
      }
      identity.append(element("span", String(start + index + 1), "rank"), label);
      heading.append(identity);
      row.append(heading);

      for (const metric of rankingMetrics) {
        const cell = element("td");
        addFigures(cell, metric, values[metric.key], previous?.[metric.key], activeComparison.missingLabel);
        row.append(cell);
      }
      return row;
    }));
  }

  async function renderPeriod() {
    const request = ++periodRequest;
    const selected = selectedComparison();
    activeComparison = undefined;
    elements.periodContent.hidden = true;
    elements.comparison.textContent = "";
    elements.periodStatus.hidden = false;
    elements.periodStatus.textContent = "正在載入報告資料…";

    let current;
    let previous;
    try {
      [current, previous] = await Promise.all([loadPeriod(selected.current), loadPeriod(selected.previous)]);
    } catch (error) {
      if (request === periodRequest) elements.periodStatus.textContent = `${error.message} 請重新載入頁面再試一次。`;
      return;
    }
    // A late response must not replace a more recent period selection.
    if (request !== periodRequest) return;

    const lsids = agentScope.get(elements.agent.value);
    current = filterPeriodByAgent(current, lsids);
    previous = filterPeriodByAgent(previous, lsids);
    elements.agentBasis.hidden = !lsids;
    const partialMonth = frequency === "month" && !isFullMonth(current);
    const missingLabel = partialMonth ? "本期未滿整月" : undefined;
    activeComparison = { current, previous, missingLabel };
    if (partialMonth) {
      elements.comparison.textContent = "本期為部分月份，待補齊後再顯示月增減。";
    } else {
      elements.comparison.textContent = previous ? `比較上期 ${periodLabel(previous, frequency)}` : "無可比較的上期資料";
    }
    renderCards(current, previous, missingLabel);
    renderAnalysis(activeComparison);
    renderRanking(activeComparison);
    elements.periodContent.hidden = false;
    elements.periodStatus.hidden = true;
  }

  function selectFrequency(nextFrequency) {
    frequency = nextFrequency;
    for (const button of elements.frequencies) {
      button.setAttribute("aria-pressed", String(button.dataset.frequency === frequency));
    }
    elements.period.replaceChildren(...report.periods[frequency].map((period, index) => {
      const option = element("option", periodLabel(period, frequency));
      option.value = String(index);
      return option;
    }));
    renderPeriod();
  }

  async function initializeAgentFilter() {
    const agents = await loadAgents();
    const preferredCodes = [
      "ECSFUNY", "LLFUNY", "LFBARRACUDA", "LFYORAM", "LFYDSM", "LLBRIAN", "LLALEXLY", "LLJOZZZ"
    ];
    const position = new Map(preferredCodes.map((code, index) => [code, index]));
    agents.sort((left, right) =>
      (position.get(left.code) ?? preferredCodes.length) - (position.get(right.code) ?? preferredCodes.length)
    );
    for (const { code, name, includesDescendants, lsids, directLsids = [] } of agents) {
      const option = element("option", name);
      if (includesDescendants) option.title = "含下層代理";
      option.value = code;
      agentScope.set(code, new Set(lsids));
      for (const id of directLsids) machineOwners.set(id, name);
      elements.agent.append(option);
    }
    if (!agentScope.size) return;
    elements.agent.value = "";
    elements.agent.addEventListener("change", renderPeriod);
    elements.agentFilter.hidden = false;
    if (activeComparison) renderRankingPage();
  }

  function initialize() {
    const available = Object.keys(report.periods).find(key => report.periods[key].length > 0);
    if (!available) {
      if (snapshot?.periods) {
        if (snapshot.dailyDays > 0) {
          const days = snapshot.dailyDays.toLocaleString(locale);
          elements.emptyReport.textContent = `已歸檔 ${days} 天，週期資料補齊後會顯示報表。`;
        }
        elements.emptyReport.hidden = false;
      } else {
        elements.error.textContent = "無法讀取資料快照。請確認 data/snapshot.js 已載入。";
        elements.error.hidden = false;
      }
      return;
    }

    // The operating export may omit the currency, while still providing values to cents.
    const money = report.currency
      ? { style: "currency", currency: report.currency, minimumFractionDigits: 0 }
      : { maximumFractionDigits: 2 };
    formats = {
      count: new Intl.NumberFormat(locale),
      signedCount: new Intl.NumberFormat(locale, { signDisplay: "exceptZero" }),
      money: new Intl.NumberFormat(locale, money),
      signedMoney: new Intl.NumberFormat(locale, { ...money, signDisplay: "exceptZero" })
    };
    if (report.currency) {
      const currencyName = new Intl.DisplayNames(locale, { type: "currency" }).of(report.currency);
      elements.currency.textContent = `金額單位 ${currencyName}（${report.currency}）`;
    } else {
      elements.currency.textContent = "金額依來源報表單位";
    }
    const date = report.asOf ?? report.updatedAt;
    if (date) {
      const label = report.asOf ? "資料截至" : "資料更新";
      elements.snapshotDate.textContent = `${label} ${date.replaceAll("-", "/")}`;
    }
    if (isMachineRanking) {
      elements.rankingTitle.textContent = "單台機台排名與上期比較";
      elements.rankingLabel.textContent = "機台（LSID）";
    }
    elements.sampleBadge.hidden = !report.demo;
    elements.meta.hidden = false;

    for (const button of elements.frequencies) {
      button.disabled = report.periods[button.dataset.frequency].length === 0;
      button.addEventListener("click", () => {
        if (button.dataset.frequency !== frequency) selectFrequency(button.dataset.frequency);
      });
    }
    for (const button of elements.analysisButtons) {
      button.addEventListener("click", () => {
        if (button.dataset.analysis === analysisKey) return;
        analysisKey = button.dataset.analysis;
        if (activeComparison) renderAnalysis(activeComparison);
      });
    }
    for (const button of elements.chartButtons) {
      button.addEventListener("click", () => {
        if (button.dataset.chart === chartMode) return;
        chartMode = button.dataset.chart;
        if (activeComparison) renderAnalysis(activeComparison);
      });
    }
    buildRankingHead();
    elements.rankingPageSize.addEventListener("change", () => {
      rankingPage = 0;
      renderRankingPage();
    });
    elements.rankingPrevious.addEventListener("click", () => {
      rankingPage -= 1;
      renderRankingPage();
    });
    elements.rankingNext.addEventListener("click", () => {
      rankingPage += 1;
      renderRankingPage();
    });
    elements.period.addEventListener("change", renderPeriod);
    if (isMachineRanking) initializeAgentFilter();
    selectFrequency(available);
    elements.report.hidden = false;
  }

  initialize();
})();
