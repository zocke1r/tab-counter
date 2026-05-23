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
