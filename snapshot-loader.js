(() => {
  "use strict";

  const payloads = Object.create(null);
  const requests = new Map();
  window.MACHINE_PROFIT_PERIODS = payloads;
  window.MACHINE_PROFIT_WEEKS = payloads;

  function loadPeriod(period) {
    // Inline snapshots remain usable, including the original demo and monthly reports.
    if (!period?.file) return Promise.resolve(period);
    if (!requests.has(period.file)) {
      const request = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = period.file;
        script.onload = () => {
          script.remove();
          const key = period.key ?? period.start;
          const data = payloads[key];
          delete payloads[key];
          if (!data || data.start !== period.start || data.end !== period.end ||
              !data.totals || !Array.isArray(data.rows)) {
            reject(new Error(`無法讀取 ${period.start} 的週資料。`));
            return;
          }
          resolve(data);
        };
        script.onerror = () => {
          script.remove();
          reject(new Error(`無法載入 ${period.start} 的週資料。`));
        };
        document.head.append(script);
      }).catch(error => {
        requests.delete(period.file);
        throw error;
      });
      requests.set(period.file, request);
    }
    return requests.get(period.file);
  }

  window.MachineProfitSnapshots = { loadPeriod };
})();
