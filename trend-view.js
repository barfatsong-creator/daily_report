(() => {
  "use strict";

  function renderTrend(container, series, { element, format, formatSigned, formatRate, periodLabel, shortLabel }) {
    const available = series.flatMap(point => point.distribution ? [point.distribution] : []);
    if (!available.length) {
      container.replaceChildren(element("p", "沒有可繪製趨勢圖的機台資料。", "muted"));
      return;
    }

    const minimum = Math.min(0, ...available.map(point => point.minimum));
    const maximum = Math.max(0, ...available.map(point => point.maximum));
    const targetStep = ((maximum - minimum) || 1) / 4;
    const magnitude = 10 ** Math.floor(Math.log10(targetStep));
    const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(value => value >= targetStep);
    const lowerTick = Math.floor(minimum / step);
    const upperTick = Math.max(lowerTick + 1, Math.ceil(maximum / step));
    const position = value => 100 * (value / step - lowerTick) / (upperTick - lowerTick);
    const scale = element("div", undefined, "trend-scale");
    const scroll = element("div", undefined, "trend-scroll");
    const plot = element("div", undefined, "trend-plot");
    const axis = element("div", undefined, "trend-grid");
    const details = element("p", undefined, "trend-detail muted");
    const tooltip = element("div", undefined, "trend-tooltip");
    const tooltipTitle = element("strong");
    const tooltipStats = element("dl");
    const tooltipFields = ["最大值", "最小值", "常規中位數"].map(label => {
      const value = element("dd");
      tooltipStats.append(element("dt", label), value);
      return value;
    });
    tooltip.hidden = true;
    tooltip.setAttribute("aria-hidden", "true");
    tooltip.append(tooltipTitle, tooltipStats);
    plot.style.setProperty("--trend-periods", series.length);
    scale.setAttribute("aria-hidden", "true");
    axis.setAttribute("aria-hidden", "true");
    for (let tick = lowerTick; tick <= upperTick; tick += 1) {
      const value = tick * step;
      const label = element("span", format(value));
      const line = element("span", undefined, tick === 0 ? "trend-zero" : undefined);
      label.style.bottom = line.style.bottom = `${position(value)}%`;
      scale.append(label);
      axis.append(line);
    }
    plot.append(axis);

    function band(className, low, high) {
      const mark = element("span", undefined, className);
      mark.style.bottom = `${position(low)}%`;
      mark.style.height = `${position(high) - position(low)}%`;
      return mark;
    }

    let activeButton;
    function hideTooltip() {
      tooltip.hidden = true;
      activeButton = undefined;
    }

    function showTooltip(button, title, values) {
      activeButton = button;
      tooltipTitle.textContent = title;
      tooltipFields.forEach((field, index) => { field.textContent = format(values[index]); });
      tooltip.hidden = false;
      const chart = container.getBoundingClientRect();
      const anchor = button.firstElementChild.getBoundingClientRect();
      const box = tooltip.getBoundingClientRect();
      const center = anchor.left + anchor.width / 2 - chart.left;
      tooltip.style.left = `${Math.max(0, Math.min(center - box.width / 2, chart.width - box.width))}px`;
      tooltip.style.top = `${Math.max(0, anchor.top - chart.top - box.height - 8)}px`;
    }

    for (const point of series) {
      const { average, comparison, distribution } = point;
      const slot = element("div", undefined, "trend-slot");
      slot.append(element("span", shortLabel(point), "trend-date"));
      const title = periodLabel(point);
      if (!distribution) {
        slot.prepend(element("span", "—", "trend-missing"));
        plot.append(slot);
        continue;
      }
      const delta = comparison?.delta ?? 0;
      const tone = delta === 0 ? "neutral" : delta > 0 ? "positive" : "negative";
      const rate = comparison?.rate == null ? "" : `（${formatRate(comparison.rate)}）`;
      const change = comparison ? `較上期 ${formatSigned(delta)}${rate}` : "無可比較上期";
      const { minimum, maximum, lowerWhisker, upperWhisker, outliers, median, sampleCount } = distribution;
      const lowerOutlier = minimum < lowerWhisker ? format(minimum) : "無";
      const upperOutlier = maximum > upperWhisker ? format(maximum) : "無";
      const summary = `${title}｜${sampleCount} 台｜單台平均 ${format(average)}（${change}）｜常規中位數 ${format(median)}｜非偏差值 ${format(lowerWhisker)}～${format(upperWhisker)}｜偏差值 ${outliers.length} 台（低端 ${lowerOutlier}、高端 ${upperOutlier}）`;
      const button = element("button", undefined, "trend-candle");
      button.type = "button";
      button.dataset.tone = tone;
      button.setAttribute("aria-label", `${summary}｜最大值 ${format(maximum)}｜最小值 ${format(minimum)}`);
      if (outliers.length) button.append(band("trend-wick", minimum, maximum));
      button.append(band("trend-body", lowerWhisker, upperWhisker));
      const show = () => {
        details.textContent = summary;
        showTooltip(button, title, [maximum, minimum, median]);
      };
      const hide = () => { if (activeButton === button) hideTooltip(); };
      for (const event of ["pointerenter", "focus", "click"]) button.addEventListener(event, show);
      for (const event of ["pointerleave", "blur"]) button.addEventListener(event, hide);
      button.addEventListener("keydown", event => { if (event.key === "Escape") hide(); });
      slot.prepend(button);
      plot.append(slot);
      details.textContent = summary;
    }
    const frame = element("div", undefined, "trend-frame");
    scroll.append(plot);
    frame.append(scale, scroll);
    container.replaceChildren(frame, details, tooltip);
    scroll.scrollLeft = scroll.scrollWidth;
    scroll.addEventListener("scroll", hideTooltip);
  }

  window.MachineProfitTrend = { renderTrend };
})();
