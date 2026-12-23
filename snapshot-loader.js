(() => {
  "use strict";

  const payloads = Object.create(null);
  const requests = new Map();
  window.MACHINE_PROFIT_PERIODS = payloads;
  window.MACHINE_PROFIT_WEEKS = payloads;

  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = path;
      script.onload = () => {
        script.remove();
        resolve();
      };
      script.onerror = () => {
        script.remove();
        reject(new Error(`無法載入 ${path}。`));
      };
      document.head.append(script);
    });
  }

  function loadPeriod(period) {
    // Inline snapshots remain usable, including the original demo and monthly reports.
    if (!period?.file) return Promise.resolve(period);
    if (!requests.has(period.file)) {
      const request = loadScript(period.file).catch(() => {
        throw new Error(`無法載入 ${period.start} 的週資料。`);
      }).then(() => {
        const key = period.key ?? period.start;
        const data = payloads[key];
        delete payloads[key];
        if (!data || data.start !== period.start || data.end !== period.end ||
            !data.totals || !Array.isArray(data.rows)) {
          throw new Error(`無法讀取 ${period.start} 的週資料。`);
        }
        return data;
      }).catch(error => {
        requests.delete(period.file);
        throw error;
      });
      requests.set(period.file, request);
    }
    return requests.get(period.file);
  }

  async function loadAgents() {
    const published = document.querySelector('meta[name="machine-profit-agent-snapshot"]')?.content;
    const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
    // The public site only loads an explicitly published snapshot.
    const path = published || (isLoopback ? "data/local-agents.json" : null);
    try {
      if (window.location.protocol === "file:") {
        await loadScript("data/local-agents.js");
        const agents = window.MACHINE_PROFIT_LOCAL_AGENTS;
        delete window.MACHINE_PROFIT_LOCAL_AGENTS;
        return Array.isArray(agents) ? agents : [];
      }
      if (!path) return [];
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) return [];
      const agents = await response.json();
      return Array.isArray(agents) ? agents : [];
    } catch {
      return [];
    }
  }

  window.MachineProfitSnapshots = { loadPeriod, loadAgents };
})();
