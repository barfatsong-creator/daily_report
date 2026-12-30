(() => {
  "use strict";

  const payloads = Object.create(null);
  const requests = new Map();
  const requestTimeout = 10000;
  window.MACHINE_PROFIT_PERIODS = payloads;
  window.MACHINE_PROFIT_WEEKS = payloads;

  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = path;
      const cleanup = () => {
        clearTimeout(timeout);
        script.onload = null;
        script.onerror = null;
        script.remove();
      };
      const fail = () => {
        cleanup();
        reject(new Error(`無法載入 ${path}。`));
      };
      const timeout = setTimeout(fail, requestTimeout);
      script.onload = () => {
        cleanup();
        resolve();
      };
      script.onerror = fail;
      document.head.append(script);
    });
  }

  function loadPeriod(period) {
    // The newest weekly reports and legacy inline snapshots need no network request.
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
      const response = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(requestTimeout) });
      if (!response.ok) return [];
      const agents = await response.json();
      return Array.isArray(agents) ? agents : [];
    } catch {
      return [];
    }
  }

  window.MachineProfitSnapshots = { loadPeriod, loadAgents };
})();
