chrome.runtime.onInstalled.addListener(() => {
  console.log('[Chasi] Extension installed — configuring side panel');
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => {
    console.error('[Chasi] Failed to set side panel behavior:', err);
  });
});

chrome.action.onClicked.addListener((tab) => {
  console.log('[Chasi] Extension icon clicked for tab:', tab.id);
});
