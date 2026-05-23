(async function main() {
  const summary = document.getElementById('summary');
  const rows = document.getElementById('rows');

  let tabs, windows;
  try {
    [tabs, windows] = await Promise.all([
      chrome.tabs.query({}),
      chrome.windows.getAll(),
    ]);
  } catch (err) {
    summary.textContent = '';
    const div = document.createElement('div');
    div.className = 'error';
    div.textContent = "Couldn't read tabs.";
    document.body.insertBefore(div, rows);
    console.error(err);
    return;
  }

  const getDomain = (hostname) => {
    try { return self.tldts.getDomain(hostname); } catch { return null; }
  };
  const grouped = self.Grouping.groupTabsByDomain(tabs, getDomain);

  summary.textContent = `${tabs.length} tab${tabs.length === 1 ? '' : 's'} across ${windows.length} window${windows.length === 1 ? '' : 's'}`;

  const entries = Object.entries(grouped).sort((a, b) => {
    if (b[1].total !== a[1].total) return b[1].total - a[1].total;
    return a[0].localeCompare(b[0]);
  });

  for (const [domain, info] of entries) {
    const subEntries = Object.entries(info.subdomains).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    });
    const expandable = subEntries.length > 1;

    const li = document.createElement('li');
    li.className = 'row' + (expandable ? ' expandable' : '');
    li.innerHTML = `
      <span class="chevron">${expandable ? '▸' : ''}</span>
      <span class="name"></span>
      <span class="count"></span>
    `;
    li.querySelector('.name').textContent = domain;
    li.querySelector('.count').textContent = info.total;
    rows.appendChild(li);

    if (!expandable) continue;

    let expanded = false;
    const subEls = [];
    li.addEventListener('click', () => {
      expanded = !expanded;
      li.querySelector('.chevron').textContent = expanded ? '▾' : '▸';
      if (expanded && subEls.length === 0) {
        for (const [sub, count] of subEntries) {
          const subLi = document.createElement('li');
          subLi.className = 'row sub';
          subLi.innerHTML = `<span class="name"></span><span class="count"></span>`;
          subLi.querySelector('.name').textContent = sub;
          subLi.querySelector('.count').textContent = count;
          li.after(...subEls, subLi);
          subEls.push(subLi);
        }
      } else {
        for (const el of subEls) el.style.display = expanded ? '' : 'none';
      }
    });
  }
})();
