(() => {
  "use strict";

  function isFullMonth(period) {
    const start = new Date(`${period.start}T00:00:00Z`);
    const end = new Date(`${period.end}T00:00:00Z`);
    const monthEnd = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    return start.getUTCDate() === 1 && end.getTime() === monthEnd.getTime();
  }

  function fromSnapshot(snapshot, locale) {
    const periods = Object.fromEntries(["week", "month"].map(frequency => {
      const sorted = (snapshot?.periods?.[frequency] ?? [])
        .map(({ models, ...period }) => ({ ...period, rows: period.rows ?? models ?? [] }))
        .sort((left, right) => right.start.localeCompare(left.start));
      return [frequency, sorted];
    }));
    const labelOrder = new Intl.Collator(locale, { numeric: true });

    function getComparison(frequency, index) {
      const current = periods[frequency][index];
      // Require a complete calendar month before applying month-over-month comparisons.
      if (frequency === "month" && !isFullMonth(current)) return { current, previous: undefined };
      // Require adjacent dates so a missing period leaves the comparison empty.
      const previousEnd = new Date(`${current.start}T00:00:00Z`);
      previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
      const endDate = previousEnd.toISOString().slice(0, 10);
      const previous = periods[frequency].find(period => period.end === endDate &&
        (frequency !== "month" || isFullMonth(period)));
      return { current, previous };
    }

    function rankRows({ current, previous }, key, direction) {
      const previousRows = new Map(previous?.rows.map(row => [row.id, row]));
      const rows = current.rows.map(row => ({
        name: snapshot.models?.[row.id] ?? row.id,
        values: row,
        previous: previousRows.get(row.id)
      }));
      return rows.sort((left, right) => {
        const difference = left.values[key] - right.values[key];
        return direction * difference || labelOrder.compare(left.name, right.name);
      });
    }

    return {
      periods,
      currency: snapshot?.currency,
      updatedAt: snapshot?.updatedAt,
      asOf: snapshot?.asOf,
      demo: snapshot?.demo,
      rankingLevel: snapshot?.rankingLevel,
      getComparison,
      rankRows
    };
  }

  function filterPeriodByAgent(period, lsids) {
    if (!period || !lsids) return period;
    const rows = period.rows.filter(row => lsids.has(row.id));
    const totals = { machineCount: rows.length };
    for (const key of ["totalIn", "totalOut", "grossNet"]) {
      // The snapshot stores one row per LSID and monetary amounts to the cent.
      totals[key] = rows.reduce((sum, row) => sum + Math.round(row[key] * 100), 0) / 100;
    }
    return { ...period, rows, totals };
  }

  function compareMetric(value, previous) {
    if (previous === undefined) return null;
    const delta = value - previous;
    // Zero has no comparison rate. An absolute baseline gives a positive rate when a loss narrows.
    const rate = previous === 0 ? null : delta / Math.abs(previous);
    return { delta, rate };
  }

  function summarizeTrend(periods, frequency, rankingLevel, metric, lsids) {
    return periods.reduce((series, period) => {
      const scoped = filterPeriodByAgent(period, lsids);
      const stats = summarizePeriodMetric(scoped, rankingLevel, metric, { perDay: false, includeAllMachines: true });
      const average = stats?.average;
      const previous = series.at(-1);
      // Require adjacent comparable periods, just like the summary cards.
      const isAdjacent = previous &&
        Date.parse(`${period.start}T00:00:00Z`) - Date.parse(`${previous.end}T00:00:00Z`) === 86_400_000;
      const comparable = isAdjacent && (frequency !== "month" || (isFullMonth(period) && isFullMonth(previous)));
      const comparison = comparable && Number.isFinite(average) && Number.isFinite(previous.average)
        ? compareMetric(average, previous.average)
        : null;
      series.push({ start: period.start, end: period.end, average, comparison, distribution: stats?.distribution });
      return series;
    }, []);
  }

  function quartile(sorted, fraction) {
    const position = (sorted.length - 1) * fraction;
    const index = Math.floor(position);
    const next = sorted[Math.ceil(position)];
    return sorted[index] + (next - sorted[index]) * (position - index);
  }

  function summarizePeriodMetric(period, rankingLevel, metric, { perDay = true, includeAllMachines = false } = {}) {
    // Only imported shift records establish the population for the period.
    if (rankingLevel !== "machine" || !Array.isArray(period.rows)) return null;
    const start = Date.parse(`${period.start}T00:00:00Z`);
    const end = Date.parse(`${period.end}T00:00:00Z`);
    // Count both endpoint dates in UTC so the denominator is independent of local time changes.
    const days = (end - start) / 86_400_000 + 1;
    if (!Number.isInteger(days) || days < 1) return null;

    // The trend uses each LSID's original period total. The distribution view uses daily averages.
    const divisor = perDay ? days : 1;
    const includeNonPositive = includeAllMachines || metric === "grossNet";
    const seen = new Set();
    const samples = [];
    let positive = 0;
    let negative = 0;
    let zero = 0;
    for (const row of period.rows) {
      const id = row?.id;
      const amount = row?.[metric];
      if (typeof id !== "string" || !id || seen.has(id) || !Number.isFinite(amount)) {
        return null;
      }
      seen.add(id);
      if (amount > 0) positive += 1;
      else if (amount < 0) negative += 1;
      else zero += 1;
      if (includeNonPositive || amount > 0) samples.push(amount / divisor);
    }

    const result = {
      days,
      positive,
      negative,
      zero,
      average: null,
      adjustedAverage: null,
      highOutlier: null,
      highCount: 0,
      distribution: null
    };
    if (!samples.length) return result;

    samples.sort((left, right) => left - right);
    const firstQuartile = quartile(samples, 0.25);
    const thirdQuartile = quartile(samples, 0.75);
    const spread = 1.5 * (thirdQuartile - firstQuartile);
    const lower = firstQuartile - spread;
    const upper = thirdQuartile + spread;
    const regular = [];
    const outliers = [];
    let highCount = 0;
    for (const value of samples) {
      if (value < lower || value > upper) outliers.push(value);
      else regular.push(value);
      if (value > upper) highCount += 1;
    }
    const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    return {
      ...result,
      average: average(samples),
      adjustedAverage: average(regular),
      highOutlier: highCount ? samples.at(-1) : null,
      highCount,
      distribution: {
        firstQuartile,
        median: quartile(samples, 0.5),
        thirdQuartile,
        lowerWhisker: regular[0],
        upperWhisker: regular.at(-1),
        minimum: samples[0],
        maximum: samples.at(-1),
        sampleCount: samples.length,
        outliers
      }
    };
  }

  window.MachineProfitReport = { fromSnapshot, compareMetric, summarizePeriodMetric, isFullMonth, filterPeriodByAgent, summarizeTrend };
})();
