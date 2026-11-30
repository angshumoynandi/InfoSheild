// Background service worker for InfoShield Chrome Extension (Manifest V3)

const API_BASE = "https://infosheild.onrender.com";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "infoshield_verify_selection",
    title: "🛡️ Verify with InfoShield",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "infoshield_verify_selection" || !info.selectionText || !tab?.id) {
    return;
  }

  const text = info.selectionText.trim();
  if (!text) return;

  // Immediately pop out the right-hand floating panel in loading state
  chrome.tabs.sendMessage(tab.id, {
    action: "SHOW_INFOSHIELD_LOADING",
    text
  }).catch(() => {});

  try {
    const response = await fetch(`${API_BASE}/api/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(errText || "InfoShield backend returned an error.");
    }

    const result = await response.json();

    chrome.tabs.sendMessage(tab.id, {
      action: "SHOW_INFOSHIELD_VERDICT",
      data: result
    });
  } catch (err) {
    chrome.tabs.sendMessage(tab.id, {
      action: "SHOW_INFOSHIELD_ERROR",
      error: err.message || "InfoShield backend is unreachable on http://localhost:8000."
    });
  }
});

// Relay feedback submissions from content scripts to bypass HTTPS mixed-content limits
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action === "SUBMIT_INFOSHIELD_FEEDBACK") {
    fetch(`${API_BASE}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message.payload)
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(await res.text());
        }
        return res.json();
      })
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message || "Feedback request failed." }));

    return true; // Keep message channel open for async response
  }
});
