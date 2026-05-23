(async function main() {
  const summaryTotalEl = document.getElementById('summaryTotal');
  const summaryWindowsEl = document.getElementById('summaryWindows');
  const rowsEl = document.getElementById('rows');

  let tabs, windows;
  try {
    [tabs, windows] = await Promise.all([
      chrome.tabs.query({}),
      chrome.windows.getAll(),
    ]);
  } catch (err) {
    console.error(err);
    return renderError();
  }

  if (!tabs.length) return renderEmpty();

  const focusedWindow = windows.find((w) => w.focused) || windows[0];
  const activeTabId = focusedWindow
    ? (tabs.find((t) => t.active && t.windowId === focusedWindow.id) || {}).id
    : null;

  renderSummary(tabs.length, windows.length);

  const model = buildModel(tabs);
  renderRows(model, activeTabId);
  wireKeyboard();

  if (rowsEl.firstElementChild) {
    rowsEl.firstElementChild.focus();
  }

  // --- rendering ---

  function renderSummary(tabCount, windowCount) {
    summaryTotalEl.innerHTML = '';
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(tabCount);
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = ' ' + (tabCount === 1 ? 'tab' : 'tabs');
    summaryTotalEl.append(num, label);
    summaryWindowsEl.textContent =
      windowCount === 1 ? '1 window' : `${windowCount} windows`;
  }

  function renderEmpty() {
    summaryTotalEl.textContent = '0 tabs';
    summaryWindowsEl.textContent = '';
    const li = document.createElement('li');
    li.className = 'notice';
    li.innerHTML = '<strong>No tabs open.</strong>This window has no tabs to count.';
    rowsEl.append(li);
  }

  function renderError() {
    summaryTotalEl.textContent = '';
    summaryWindowsEl.textContent = '';
    const li = document.createElement('li');
    li.className = 'notice';
    li.innerHTML = "<strong>Couldn't read tabs.</strong>The tabs permission may have been revoked.";
    rowsEl.append(li);
  }

  function renderRows(model, activeTabId) {
    const { domains, internals } = model;

    for (const domain of domains) {
      rowsEl.append(renderDomain(domain, activeTabId));
    }

    if (internals) {
      const divider = document.createElement('li');
      divider.className = 'internals-divider';
      divider.setAttribute('aria-hidden', 'true');
      rowsEl.append(divider);
      rowsEl.append(renderInternals(internals, activeTabId));
    }
  }

  function renderDomain(domain, activeTabId) {
    const expandable = domain.total > 0;
    const multiSub = domain.subdomains.length > 1;

    const row = makeRow({
      name: domain.name,
      count: domain.total,
      expandable,
    });

    if (!expandable) return row;

    const children = makeChildrenContainer();
    const inner = children.firstElementChild;

    let materialized = false;
    const materialize = () => {
      if (materialized) return;
      materialized = true;
      if (multiSub) {
        for (const sub of domain.subdomains) {
          inner.append(renderSubdomain(sub, activeTabId));
        }
      } else {
        for (const tab of domain.tabs) {
          inner.append(renderTab(tab, activeTabId, false));
        }
      }
    };

    wireDisclosure(row, children, materialize);

    const frag = document.createDocumentFragment();
    frag.append(row, children);
    return frag;
  }

  function renderSubdomain(sub, activeTabId) {
    const expandable = sub.tabs.length > 0;
    const row = makeRow({
      name: sub.name,
      count: sub.tabs.length,
      expandable,
      modifier: 'sub',
    });
    if (!expandable) return row;

    const children = makeChildrenContainer();
    const inner = children.firstElementChild;
    let materialized = false;
    wireDisclosure(row, children, () => {
      if (materialized) return;
      materialized = true;
      for (const tab of sub.tabs) {
        inner.append(renderTab(tab, activeTabId, true));
      }
    });

    const frag = document.createDocumentFragment();
    frag.append(row, children);
    return frag;
  }

  function renderTab(tab, activeTabId, underSub) {
    const row = document.createElement('li');
    row.className = 'row tab' + (underSub ? ' under-sub' : '');
    row.tabIndex = 0;
    row.dataset.kind = 'tab';
    row.dataset.tabId = String(tab.id);
    row.title = tab.url || '';
    if (tab.id === activeTabId) row.dataset.active = 'true';

    const fav = document.createElement('span');
    fav.className = 'favicon';
    fav.setAttribute('aria-hidden', 'true');
    const faviconUrl = buildFaviconUrl(tab.url);
    if (faviconUrl) fav.style.backgroundImage = `url("${faviconUrl}")`;

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = tab.title || tab.url || '(untitled)';

    row.append(fav, name);
    row.addEventListener('click', () => focusTab(tab));
    return row;
  }

  function renderInternals(internals, activeTabId) {
    const row = makeRow({
      name: 'Browser internals',
      count: internals.total,
      expandable: internals.schemes.length > 0,
      modifier: 'internals',
    });
    if (!internals.schemes.length) return row;

    const children = makeChildrenContainer();
    const inner = children.firstElementChild;
    let materialized = false;
    wireDisclosure(row, children, () => {
      if (materialized) return;
      materialized = true;
      for (const scheme of internals.schemes) {
        inner.append(renderScheme(scheme, activeTabId));
      }
    });

    const frag = document.createDocumentFragment();
    frag.append(row, children);
    return frag;
  }

  function renderScheme(scheme, activeTabId) {
    const expandable = scheme.tabs.length > 0;
    const row = makeRow({
      name: scheme.name,
      count: scheme.tabs.length,
      expandable,
      modifier: 'sub scheme',
    });
    if (!expandable) return row;

    const children = makeChildrenContainer();
    const inner = children.firstElementChild;
    let materialized = false;
    wireDisclosure(row, children, () => {
      if (materialized) return;
      materialized = true;
      for (const tab of scheme.tabs) {
        inner.append(renderTab(tab, activeTabId, true));
      }
    });

    const frag = document.createDocumentFragment();
    frag.append(row, children);
    return frag;
  }

  // --- row primitives ---

  function makeRow({ name, count, expandable, modifier }) {
    const li = document.createElement('li');
    li.className = 'row' + (modifier ? ' ' + modifier : '');
    li.tabIndex = 0;
    li.dataset.expandable = String(!!expandable);
    if (expandable) {
      li.setAttribute('aria-expanded', 'false');
      li.setAttribute('role', 'button');
    }

    const chevron = document.createElement('span');
    chevron.className = 'chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '›'; // ›

    const nameEl = document.createElement('span');
    nameEl.className = 'name';
    nameEl.textContent = name;

    const countEl = document.createElement('span');
    countEl.className = 'count';
    countEl.textContent = String(count);

    li.append(chevron, nameEl, countEl);
    return li;
  }

  function makeChildrenContainer() {
    const wrap = document.createElement('div');
    wrap.className = 'children';
    const inner = document.createElement('ul');
    inner.className = 'children-inner rows';
    inner.style.padding = '0';
    wrap.append(inner);
    return wrap;
  }

  function wireDisclosure(row, container, materialize) {
    const toggle = () => {
      const expanded = row.getAttribute('aria-expanded') === 'true';
      if (!expanded) materialize();
      row.setAttribute('aria-expanded', String(!expanded));
    };
    row.addEventListener('click', toggle);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      } else if (e.key === 'ArrowRight' && row.getAttribute('aria-expanded') === 'false') {
        e.preventDefault();
        materialize();
        row.setAttribute('aria-expanded', 'true');
      } else if (e.key === 'ArrowLeft' && row.getAttribute('aria-expanded') === 'true') {
        e.preventDefault();
        row.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // --- keyboard nav across visible rows ---

  function wireKeyboard() {
    rowsEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const visible = Array.from(rowsEl.querySelectorAll('.row')).filter(isVisible);
      const i = visible.indexOf(document.activeElement);
      if (i === -1) return;
      const next = e.key === 'ArrowDown' ? visible[i + 1] : visible[i - 1];
      if (next) {
        e.preventDefault();
        next.focus();
      }
    });
  }

  function isVisible(el) {
    return el.offsetParent !== null && el.getClientRects().length > 0;
  }

  // --- tab focus ---

  async function focusTab(tab) {
    try {
      await chrome.tabs.update(tab.id, { active: true });
      if (tab.windowId != null) {
        await chrome.windows.update(tab.windowId, { focused: true });
      }
      window.close();
    } catch (err) {
      console.error('Tab Counter: failed to focus tab', err);
    }
  }

  // --- favicons via the MV3 _favicon API ---

  function buildFaviconUrl(pageUrl) {
    if (!pageUrl) return null;
    try {
      const u = new URL(chrome.runtime.getURL('/_favicon/'));
      u.searchParams.set('pageUrl', pageUrl);
      u.searchParams.set('size', '32');
      return u.toString();
    } catch {
      return null;
    }
  }

  // --- data model ---

  function buildModel(tabs) {
    const getDomain = (hostname) => {
      try { return self.tldts.getDomain(hostname); } catch { return null; }
    };

    const grouped = self.Grouping.groupTabsByDomain(tabs, getDomain);
    const INTERNALS_KEY = 'Browser internals';

    // Index tabs by domain → subdomain → [tabs]
    // For internals, by scheme → [tabs]
    const byDomain = new Map();
    const internalsByScheme = new Map();

    for (const tab of tabs) {
      const url = (tab && tab.url) || (tab && tab.pendingUrl) || '';
      let hostname = null;
      let scheme = null;
      try {
        const u = new URL(url);
        if (u.protocol === 'http:' || u.protocol === 'https:') {
          hostname = u.hostname;
        } else if (u.protocol === 'chrome:') scheme = 'chrome://';
        else if (u.protocol === 'chrome-extension:') scheme = 'chrome-extension://';
        else if (u.protocol === 'file:') scheme = 'file://';
        else if (u.protocol === 'about:') scheme = 'about:';
        else scheme = u.protocol + '//';
      } catch {
        scheme = '(no url)';
      }

      if (hostname != null) {
        const reg = getDomain(hostname) || hostname;
        if (!byDomain.has(reg)) byDomain.set(reg, new Map());
        const subs = byDomain.get(reg);
        if (!subs.has(hostname)) subs.set(hostname, []);
        subs.get(hostname).push(tab);
      } else {
        if (!internalsByScheme.has(scheme)) internalsByScheme.set(scheme, []);
        internalsByScheme.get(scheme).push(tab);
      }
    }

    const domains = [];
    for (const [name, info] of Object.entries(grouped)) {
      if (name === INTERNALS_KEY) continue;
      const subsMap = byDomain.get(name) || new Map();
      const subdomains = Array.from(subsMap.entries())
        .map(([subName, subTabs]) => ({ name: subName, tabs: subTabs }))
        .sort((a, b) => b.tabs.length - a.tabs.length || a.name.localeCompare(b.name));
      const allTabs = subdomains.flatMap((s) => s.tabs);
      domains.push({ name, total: info.total, subdomains, tabs: allTabs });
    }
    domains.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

    let internals = null;
    if (grouped[INTERNALS_KEY]) {
      const schemes = Array.from(internalsByScheme.entries())
        .map(([name, schemeTabs]) => ({ name, tabs: schemeTabs }))
        .sort((a, b) => b.tabs.length - a.tabs.length || a.name.localeCompare(b.name));
      internals = { total: grouped[INTERNALS_KEY].total, schemes };
    }

    return { domains, internals };
  }
})();
