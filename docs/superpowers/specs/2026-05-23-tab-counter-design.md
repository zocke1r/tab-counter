# Tab Counter Chrome Extension — Design

**Date:** 2026-05-23
**Status:** Approved

## Overview

A Manifest V3 Chrome extension that shows the total number of open tabs as a toolbar badge, with a popup giving a per-domain breakdown that expands to subdomains on click.

## Goals

- At-a-glance count of all open tabs across all Chrome windows, shown on the toolbar icon.
- On click, a popup that shows tab counts grouped by registrable domain (e.g. `google.com`), expandable to subdomain detail.
- Stay correct as tabs are opened, closed, or navigate to new URLs.

## Non-Goals

- No tab management actions (no close, move, switch-to from the popup). Counting only.
- No persistence across sessions. State is derived from `chrome.tabs` on demand.
- No options page or user-configurable settings.
- No telemetry, no network requests.

## Architecture

Three small components, each with one responsibility:

1. **`manifest.json`** — MV3 manifest. Permission: `tabs`. Declares a background service worker and an `action` (toolbar icon + popup HTML).
2. **`background.js`** — Service worker that owns the badge. Recomputes the total tab count and calls `chrome.action.setBadgeText` whenever tabs change.
3. **`popup.html` + `popup.js` + `popup.css`** — Renders the per-domain breakdown each time the popup opens. No persistent state.

A pure module **`lib/grouping.js`** holds the domain-grouping logic so it can be unit-tested in Node without Chrome.

## Data Flow

### Badge update path
```
tabs.onCreated | tabs.onRemoved | tabs.onUpdated(url change)
        │
        ▼
background.js: chrome.tabs.query({}) → tabs.length
        │
        ▼
chrome.action.setBadgeText({ text: String(count) })
```

The service worker also runs the same update on `runtime.onStartup` and `runtime.onInstalled` to handle the case where it was asleep when tabs changed (MV3 service workers are not always alive — but tab events wake it).

### Popup path
```
popup opens
   │
   ▼
chrome.tabs.query({})  +  chrome.windows.getAll()
   │
   ▼
groupTabsByDomain(tabs) → { [registrableDomain]: { total, subdomains: { [hostname]: count } } }
   │
   ▼
render: header ("N tabs across M windows"), sorted rows, click handlers for expand/collapse
```

The popup recomputes fresh on every open. No caching, no message passing to the service worker.

## Domain Grouping

### Registrable domain via tldts

Chrome extensions don't ship with a Public Suffix List. We vendor [tldts](https://www.npmjs.com/package/tldts) as a single bundled JS file (~60KB minified) loaded only by the popup. The service worker doesn't need it — it only counts.

`groupTabsByDomain(tabs)` returns:
```js
{
  "google.com": {
    total: 18,
    subdomains: {
      "mail.google.com": 8,
      "docs.google.com": 6,
      "www.google.com": 4
    }
  },
  ...
}
```

### Special URL buckets

URLs without a normal hostname are grouped under a single **"Browser pages"** bucket:
- `chrome://*` (settings, history, extensions, etc.)
- `chrome-extension://*`
- `file://*`
- `about:*`
- Empty / missing URL

The top-level row is "Browser pages" with the combined count. Expanding it shows one sub-row per scheme (`chrome://`, `chrome-extension://`, `file://`, `about:`) with its count.

### Sorting

Top-level rows sorted by `total` descending. Ties broken alphabetically. Subdomains within an expanded row sorted the same way.

## UI Sketch (popup)

Collapsed state:
```
┌─────────────────────────────────┐
│  47 tabs across 3 windows       │
├─────────────────────────────────┤
│ ▸ google.com              18    │
│ ▸ github.com               9    │
│ ▸ youtube.com              7    │
│   stackoverflow.com        4    │
│   Browser pages            3    │
│   …                             │
└─────────────────────────────────┘
```

Expanded (after clicking `google.com`):
```
│ ▾ google.com              18    │
│     mail.google.com        8    │
│     docs.google.com        6    │
│     www.google.com         4    │
```

A row with only one subdomain (so expanding adds no information) renders without the `▸` chevron and is not clickable.

## Error Handling

- **Tab with no/invalid URL** → "Browser pages" bucket.
- **`chrome.tabs.query` failure in popup** → popup shows "Couldn't read tabs" message.
- **`chrome.tabs.query` failure in background** → badge shows `?` until the next successful update.

No silent failures. No retry loops.

## Testing

Chrome extensions are awkward to unit-test end-to-end, so the design favors **manual verification** with a focused unit test for the only piece of non-trivial logic:

- `groupTabsByDomain(tabs)` is a pure function in `lib/grouping.js`. Unit tested with `node --test` using fixture arrays of `{ url }` objects. Covers: normal subdomains, eTLD+1 cases like `co.uk` and `github.io`, the Browser-pages bucket, sorting, empty input.
- Badge updates and popup rendering verified manually by loading the unpacked extension and exercising tab open/close/navigate.

## File Layout

```
tab-counter/
  manifest.json
  background.js
  popup.html
  popup.js
  popup.css
  lib/
    tldts.js          (vendored, bundled UMD build)
    grouping.js       (pure: groupTabsByDomain, takes a getDomain fn)
  test/
    grouping.test.js  (node --test)
  icons/
    icon-16.png
    icon-48.png
    icon-128.png
```

`grouping.js` takes the PSL-lookup function as a dependency so the unit test can inject a stub instead of loading tldts.

## Open Questions

None. Design approved by user 2026-05-23.
