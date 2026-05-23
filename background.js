// Warm amber, derived from the popup accent (oklch ~0.55 0.13 50).
// Kept slightly darker than the popup hue so white badge text reads cleanly.
const BADGE_BG = '#9c5418';
const BADGE_TEXT = '#fbf4ec';

async function updateBadge() {
  try {
    const tabs = await chrome.tabs.query({});
    const count = tabs.length;
    await chrome.action.setBadgeText({ text: String(count) });
    await chrome.action.setBadgeBackgroundColor({ color: BADGE_BG });
    if (chrome.action.setBadgeTextColor) {
      await chrome.action.setBadgeTextColor({ color: BADGE_TEXT });
    }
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
