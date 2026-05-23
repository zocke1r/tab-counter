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
    'Browser internals': {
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
