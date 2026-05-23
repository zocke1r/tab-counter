# Tab Counter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Manifest V3 Chrome extension that shows total open-tab count as a toolbar badge, with a popup showing tab counts grouped by registrable domain (expandable to subdomains).

**Architecture:** Service worker keeps the toolbar badge in sync with tab events. Popup is computed fresh on open: it queries all tabs, groups them by registrable domain via vendored `tldts`, and renders sorted rows with click-to-expand subdomain detail. Domain-grouping logic is a pure function in its own module, dependency-injected with the PSL lookup so it's testable in plain Node.

**Tech Stack:** Manifest V3, vanilla JS (no build step), vendored `tldts` for Public Suffix List, `node --test` for unit tests.

---

## File Structure

```
tab-counter/
  manifest.json              -- MV3 manifest, declares background + action
  background.js              -- Service worker: keeps badge in sync
  popup.html                 -- Popup structure
  popup.css                  -- Popup styling
  popup.js                   -- Popup: query tabs, group, render
  lib/
    grouping.js              -- Pure: groupTabsByDomain(tabs, getDomain)
    tldts.js                 -- Vendored tldts UMD bundle
  test/
    grouping.test.js         -- node --test unit tests for grouping
  icons/
    icon-16.png, icon-48.png, icon-128.png
```

**Boundaries:**
- `lib/grouping.js` knows nothing about Chrome APIs, the DOM, or tldts. It takes tabs (plain `{ url }` objects) and a `getRegistrableDomain(hostname)` function. Pure.
- `background.js` only does badge updates. Never touches DOM/popup.
- `popup.js` only renders. Never sets the badge.
- `lib/tldts.js` is vendored — never hand-edited.

---

### Task 1: Project scaffolding — manifest + icons

**Files:**
- Create: `manifest.json`
- Create: `icons/icon-16.png`, `icons/icon-48.png`, `icons/icon-128.png`

- [ ] **Step 1: Create the manifest**

Create `manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Tab Counter",
  "version": "0.1.0",
  "description": "Shows the number of open tabs as a badge, with per-domain breakdown.",
  "permissions": ["tabs"],
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_title": "Tab Counter",
    "default_popup": "popup.html",
    "default_icon": {
      "16": "icons/icon-16.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png"
    }
  },
  "icons": {
    "16": "icons/icon-16.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  }
}
```

- [ ] **Step 2: Generate placeholder icons**

Run this Node one-liner (no dependencies) to create three solid-blue PNGs of the right sizes. Save the script as `scripts/make-icons.js` and run it:

Create `scripts/make-icons.js`:

```js
// Generates 16/48/128 solid-color PNGs with no external dependencies.
// Each PNG is a single IDAT chunk of a solid color. CRC computed inline.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c, table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makePng(size, [r, g, b]) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  // Raw scanlines: filter byte 0 + RGB per pixel.
  const rowLen = 1 + size * 3;
  const raw = Buffer.alloc(rowLen * size);
  for (let y = 0; y < size; y++) {
    raw[y * rowLen] = 0;
    for (let x = 0; x < size; x++) {
      const off = y * rowLen + 1 + x * 3;
      raw[off] = r; raw[off + 1] = g; raw[off + 2] = b;
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const outDir = path.join(__dirname, '..', 'icons');
fs.mkdirSync(outDir, { recursive: true });
const color = [37, 99, 235]; // blue-600
for (const size of [16, 48, 128]) {
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), makePng(size, color));
  console.log(`wrote icons/icon-${size}.png`);
}
```

Run:

```bash
node scripts/make-icons.js
```

Expected output:
```
wrote icons/icon-16.png
wrote icons/icon-48.png
wrote icons/icon-128.png
```

- [ ] **Step 3: Verify files exist**

Run:

```bash
ls icons/
```

Expected: `icon-128.png  icon-16.png  icon-48.png`

- [ ] **Step 4: Commit**

```bash
git add manifest.json icons/ scripts/make-icons.js
git commit -m "Scaffold MV3 manifest and placeholder icons"
```

---

### Task 2: Pure grouping function — TDD

**Files:**
- Create: `test/grouping.test.js`
- Create: `lib/grouping.js`

The grouping function takes tabs (`{ url }` objects) and a `getRegistrableDomain(hostname)` function. Returns `{ [domain]: { total, subdomains: { [hostnameOrScheme]: count } } }`. Browser pages (chrome://, chrome-extension://, file://, about:, empty) go into a single bucket keyed `"Browser pages"`, with subdomains keyed by scheme like `"chrome://"`.

- [ ] **Step 1: Write the failing tests**

Create `test/grouping.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert');
const { groupTabsByDomain } = require('../lib/grouping.js');

// Stub PSL: returns last two labels for plain hostnames, special-cases co.uk and github.io.
function fakeGetDomain(hostname) {
  if (!hostname) return null;
  const parts = hostname.split('.');
  if (parts.length < 2) return hostname;
  const last2 = parts.slice(-2).join('.');
  const last3 = parts.slice(-3).join('.');
  if (last2 === 'co.uk' || last2.endsWith('.github.io')) return last3;
  if (parts.slice(-2).join('.') === 'github.io') return last3;
  return last2;
}

test('empty input returns empty object', () => {
  assert.deepStrictEqual(groupTabsByDomain([], fakeGetDomain), {});
});

test('groups subdomains under their registrable domain', () => {
  const tabs = [
    { url: 'https://mail.google.com/inbox' },
    { url: 'https://mail.google.com/sent' },
    { url: 'https://docs.google.com/doc/1' },
    { url: 'https://www.google.com/' },
  ];
  const out = groupTabsByDomain(tabs, fakeGetDomain);
  assert.deepStrictEqual(out, {
    'google.com': {
      total: 4,
      subdomains: {
        'mail.google.com': 2,
        'docs.google.com': 1,
        'www.google.com': 1,
      },
    },
  });
});

test('handles multi-label public suffixes (co.uk)', () => {
  const tabs = [
    { url: 'https://www.bbc.co.uk/news' },
    { url: 'https://bbc.co.uk/sport' },
  ];
  const out = groupTabsByDomain(tabs, fakeGetDomain);
  assert.deepStrictEqual(out, {
    'bbc.co.uk': {
      total: 2,
      subdomains: {
        'www.bbc.co.uk': 1,
        'bbc.co.uk': 1,
      },
    },
  });
});

test('buckets browser pages by scheme', () => {
  const tabs = [
    { url: 'chrome://settings/' },
    { url: 'chrome://history/' },
    { url: 'chrome-extension://abcdef/popup.html' },
    { url: 'about:blank' },
    { url: 'file:///C:/tmp/x.html' },
    { url: '' },
    { url: undefined },
  ];
  const out = groupTabsByDomain(tabs, fakeGetDomain);
  assert.deepStrictEqual(out, {
    'Browser pages': {
      total: 7,
      subdomains: {
        'chrome://': 2,
        'chrome-extension://': 1,
        'about:': 1,
        'file://': 1,
        '(no url)': 2,
      },
    },
  });
});

test('falls back to hostname when PSL returns null', () => {
  const tabs = [{ url: 'http://localhost:3000/' }];
  const out = groupTabsByDomain(tabs, () => null);
  assert.deepStrictEqual(out, {
    'localhost': {
      total: 1,
      subdomains: { 'localhost': 1 },
    },
  });
});

test('uses pendingUrl when url is empty', () => {
  const tabs = [{ url: '', pendingUrl: 'https://github.com/foo' }];
  const out = groupTabsByDomain(tabs, fakeGetDomain);
  assert.deepStrictEqual(out, {
    'github.com': {
      total: 1,
      subdomains: { 'github.com': 1 },
    },
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
node --test test/grouping.test.js
```

Expected: FAIL with "Cannot find module '../lib/grouping.js'".

- [ ] **Step 3: Implement the grouping function**

Create `lib/grouping.js`:

```js
const BROWSER_PAGES = 'Browser pages';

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

module.exports = { groupTabsByDomain, BROWSER_PAGES };
```

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
node --test test/grouping.test.js
```

Expected: all 6 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/grouping.js test/grouping.test.js
git commit -m "Add pure tab-grouping module with unit tests"
```

---

### Task 3: Vendor tldts

**Files:**
- Create: `lib/tldts.js`

The popup needs a Public Suffix List lookup. We vendor the `tldts` UMD bundle so there's no build step.

- [ ] **Step 1: Download the tldts UMD bundle**

Run (PowerShell):

```powershell
Invoke-WebRequest -Uri "https://cdn.jsdelivr.net/npm/tldts@6/dist/index.umd.min.js" -OutFile "lib/tldts.js"
```

Or with curl:

```bash
curl -L -o lib/tldts.js https://cdn.jsdelivr.net/npm/tldts@6/dist/index.umd.min.js
```

- [ ] **Step 2: Verify the file looks right**

Run:

```bash
node -e "const t = require('./lib/tldts.js'); console.log(t.getDomain('mail.google.com'), t.getDomain('www.bbc.co.uk'))"
```

Expected: `google.com bbc.co.uk`

If that fails because the UMD form doesn't expose CommonJS directly, that's fine — the file still works in browser-style `<script>` loading, which is how the popup uses it. To verify the file isn't HTML/garbage:

```bash
node -e "const s = require('fs').readFileSync('lib/tldts.js','utf8'); console.log('bytes:', s.length, 'looks like JS:', /function|=>|var |const /.test(s.slice(0,200)))"
```

Expected: bytes is roughly 60–120kB and "looks like JS: true".

- [ ] **Step 3: Commit**

```bash
git add lib/tldts.js
git commit -m "Vendor tldts UMD bundle for Public Suffix List lookups"
```

---

### Task 4: Service worker — badge updates

**Files:**
- Create: `background.js`

The service worker counts all open tabs and writes that number to the toolbar badge. It reruns the count on startup, install, and any tab create/remove/URL-change event.

- [ ] **Step 1: Write the service worker**

Create `background.js`:

```js
async function updateBadge() {
  try {
    const tabs = await chrome.tabs.query({});
    const count = tabs.length;
    await chrome.action.setBadgeText({ text: String(count) });
    await chrome.action.setBadgeBackgroundColor({ color: '#2563eb' });
  } catch (err) {
    console.error('Tab Counter: failed to update badge', err);
    try { await chrome.action.setBadgeText({ text: '?' }); } catch {}
  }
}

chrome.runtime.onStartup.addListener(updateBadge);
chrome.runtime.onInstalled.addListener(updateBadge);
chrome.tabs.onCreated.addListener(updateBadge);
chrome.tabs.onRemoved.addListener(updateBadge);
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  // URL changes don't change the count, but onCreated/onRemoved already cover open/close.
  // We still recount on URL change so the popup data and badge stay coherent if anything
  // ever derives from the same path.
  if (changeInfo.url) updateBadge();
});

// Run once when the worker first wakes (covers cold-start before any event fires).
updateBadge();
```

- [ ] **Step 2: Load the extension and verify the badge**

Manual:
1. Open `chrome://extensions`
2. Toggle "Developer mode" on
3. Click "Load unpacked" and select the `tab-counter` folder
4. Verify the icon shows a number badge matching your open-tab count
5. Open a new tab, confirm the badge increments
6. Close a tab, confirm it decrements

If the badge doesn't appear: open the extension's "service worker" inspector from the extensions page and check the console for errors.

- [ ] **Step 3: Commit**

```bash
git add background.js
git commit -m "Add service worker that keeps badge in sync with tab count"
```

---

### Task 5: Popup structure — HTML and CSS

**Files:**
- Create: `popup.html`
- Create: `popup.css`

- [ ] **Step 1: Create popup.html**

Create `popup.html`:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <link rel="stylesheet" href="popup.css">
  </head>
  <body>
    <header id="summary">Loading…</header>
    <ul id="rows" class="rows"></ul>
    <script src="lib/tldts.js"></script>
    <script src="lib/grouping.js"></script>
    <script src="popup.js"></script>
  </body>
</html>
```

Note: `lib/grouping.js` uses `module.exports`, which won't work in the browser. We handle that in Task 6 by making the module both Node- and browser-compatible.

- [ ] **Step 2: Create popup.css**

Create `popup.css`:

```css
:root {
  color-scheme: light dark;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  font-size: 13px;
}
body {
  margin: 0;
  min-width: 280px;
  max-width: 340px;
  max-height: 480px;
  overflow-y: auto;
}
#summary {
  padding: 10px 12px;
  font-weight: 600;
  border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent);
}
.rows { list-style: none; margin: 0; padding: 4px 0; }
.row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  cursor: default;
}
.row.expandable { cursor: pointer; }
.row.expandable:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
.chevron {
  display: inline-block;
  width: 10px;
  text-align: center;
  opacity: 0.6;
}
.row .name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row .count {
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}
.sub {
  padding-left: 28px;
  font-size: 12px;
  opacity: 0.85;
}
.error { padding: 10px 12px; color: #b91c1c; }
```

- [ ] **Step 3: Commit**

```bash
git add popup.html popup.css
git commit -m "Add popup HTML structure and styling"
```

---

### Task 6: Make grouping.js work in both Node and the browser

**Files:**
- Modify: `lib/grouping.js`

The Node `require('module')` and browser `<script>` need different export shapes. We add a UMD-ish footer.

- [ ] **Step 1: Update the export footer in lib/grouping.js**

Replace the last line of `lib/grouping.js`:

Old:
```js
module.exports = { groupTabsByDomain, BROWSER_PAGES };
```

New:
```js
const __api = { groupTabsByDomain, BROWSER_PAGES };
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __api;
} else if (typeof self !== 'undefined') {
  self.Grouping = __api;
}
```

- [ ] **Step 2: Re-run tests to verify Node still works**

Run:

```bash
node --test test/grouping.test.js
```

Expected: all 6 tests PASS.

- [ ] **Step 3: Commit**

```bash
git add lib/grouping.js
git commit -m "Make grouping module work in both Node and browser"
```

---

### Task 7: Popup rendering logic

**Files:**
- Create: `popup.js`

- [ ] **Step 1: Write popup.js**

Create `popup.js`:

```js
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
```

- [ ] **Step 2: Reload the extension and verify the popup**

Manual:
1. Open `chrome://extensions`, click the reload icon on the Tab Counter card
2. Click the toolbar icon
3. Verify the header reads `N tabs across M windows`
4. Verify domains appear sorted by count desc
5. Verify clicking a `▸` row reveals subdomains; clicking again collapses
6. Verify rows with only one subdomain have no chevron and don't react to clicks
7. Verify `chrome://`, `chrome-extension://`, etc. roll up under "Browser pages"

If the popup is blank: right-click the toolbar icon → "Inspect popup" and check the console.

- [ ] **Step 3: Commit**

```bash
git add popup.js
git commit -m "Render per-domain tab breakdown in popup"
```

---

### Task 8: End-to-end manual verification

**Files:** None — pure verification.

- [ ] **Step 1: Walk through the user-facing flows**

For each scenario, note pass/fail in your head; if anything fails, file as a follow-up rather than scope-creeping this task.

1. Fresh load: total in popup header matches the badge number.
2. Open 5 new tabs to the same site (e.g., 5 google.com tabs) → popup shows google.com row with `+5` from before, badge increments by 5.
3. Open a tab to `mail.google.com` and one to `docs.google.com` → expanding `google.com` shows both subdomains with correct counts.
4. Open a BBC URL (`www.bbc.co.uk`) → grouped under `bbc.co.uk`, not `co.uk`.
5. Open Chrome settings (`chrome://settings`) → goes into "Browser pages", expanding shows `chrome://` count.
6. Use multiple windows → header reads "N tabs across M windows" with M ≥ 2.
7. Close some tabs → badge decrements; reopening popup reflects new counts.

- [ ] **Step 2: Tag the verified release**

```bash
git tag v0.1.0
```

(No push — local tag only.)

---

## Self-Review Notes

- Spec coverage:
  - Badge: Task 4 ✓
  - Popup with per-domain breakdown: Tasks 5+7 ✓
  - Expandable hybrid grouping: Task 7 ✓
  - Registrable domain via tldts: Task 3 ✓
  - Browser pages bucket: Tasks 2+7 ✓
  - Pure groupTabsByDomain with PSL injected: Task 2 ✓
  - Unit tests for grouping: Task 2 ✓
  - Manual verification: Task 8 ✓
- Type/name consistency: `groupTabsByDomain`, `BROWSER_PAGES`, `self.Grouping`, `self.tldts.getDomain` referenced consistently across Tasks 2/6/7.
- No placeholders; every step has runnable code or commands.
