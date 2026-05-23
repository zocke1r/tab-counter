const BROWSER_PAGES = 'Browser internals';

function classifyUrl(rawUrl) {
  if (!rawUrl) return { browserScheme: '(no url)' };
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return { hostname: u.hostname };
    }
    if (u.protocol === 'chrome:') return { browserScheme: 'chrome://' };
    if (u.protocol === 'chrome-extension:') return { browserScheme: 'chrome-extension://' };
    if (u.protocol === 'file:') return { browserScheme: 'file://' };
    if (u.protocol === 'about:') return { browserScheme: 'about:' };
    return { browserScheme: u.protocol + (u.protocol.endsWith(':') ? '//' : '') };
  } catch {
    return { browserScheme: '(no url)' };
  }
}

function groupTabsByDomain(tabs, getRegistrableDomain) {
  const out = {};
  const bumpSub = (domain, sub) => {
    if (!out[domain]) out[domain] = { total: 0, subdomains: {} };
    out[domain].total += 1;
    out[domain].subdomains[sub] = (out[domain].subdomains[sub] || 0) + 1;
  };

  for (const tab of tabs) {
    const url = (tab && tab.url) || (tab && tab.pendingUrl) || '';
    const { hostname, browserScheme } = classifyUrl(url);
    if (browserScheme !== undefined) {
      bumpSub(BROWSER_PAGES, browserScheme);
      continue;
    }
    const registrable = getRegistrableDomain(hostname) || hostname;
    bumpSub(registrable, hostname);
  }
  return out;
}

const __api = { groupTabsByDomain, BROWSER_PAGES };
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __api;
} else if (typeof self !== 'undefined') {
  self.Grouping = __api;
}
