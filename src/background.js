const SETTINGS_KEY = "nf.settings.v1";
const DEFAULT_SETTINGS = {
  enabled: true,
  newsFilterEnabled: true,
  deepScanEnabled: true,
  articlePageGuardEnabled: true,
  commentBlockEnabled: true,
  commentHoverHintEnabled: true,
  commentRightClickEnabled: true,
  cleanerEnabled: true,
  focusHomeEnabled: false,
  googleSearchEnabled: true,
  blockedKeywords: [],
  blockedUsers: [],
  hiddenSelectorsByHost: {}
};

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get({ [SETTINGS_KEY]: null });
  if (!data[SETTINGS_KEY]) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: DEFAULT_SETTINGS });
  }

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "nf-hide-element",
      title: "Naver Focus: 이 영역 숨기기",
      contexts: ["page", "link", "image", "selection"]
    });
    chrome.contextMenus.create({
      id: "nf-open-options",
      title: "Naver Focus 설정 열기",
      contexts: ["page"]
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "nf-open-options") {
    chrome.runtime.openOptionsPage();
    return;
  }
  if (info.menuItemId === "nf-hide-element" && tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: "NF_HIDE_CONTEXT_TARGET" }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "NF_FETCH_ARTICLE") return undefined;

  const url = String(message.url || "");
  if (!/^https:\/\/([a-z0-9-]+\.)*naver\.com\//i.test(url)) {
    sendResponse({ ok: false, error: "UNSUPPORTED_URL" });
    return false;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  fetch(url, {
    credentials: "omit",
    redirect: "follow",
    signal: controller.signal,
    headers: { "Accept": "text/html,application/xhtml+xml" }
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(`HTTP_${response.status}`);
      const text = await response.text();
      return {
        ok: true,
        url: response.url,
        html: text.slice(0, 950000)
      };
    })
    .then(sendResponse)
    .catch((error) => sendResponse({ ok: false, error: error?.message || "FETCH_FAILED" }))
    .finally(() => clearTimeout(timeoutId));

  return true;
});

// Only an actual Naver search content script can request a Google result page.
// No cookies, Google account data, API keys, or third-party proxies are used.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "NF_GOOGLE_SEARCH") return undefined;
  let source;
  try { source = new URL(sender.url); } catch (_) { return false; }
  if (source.protocol !== "https:" || !["search.naver.com", "m.search.naver.com"].includes(source.hostname)) return false;
  const query = typeof message.query === "string" ? message.query.trim() : "";
  const page = Number(message.page);
  if (!query || query.length > 500 || !Number.isInteger(page) || page < 0 || page > 9 || source.searchParams.get("query")?.trim() !== query) {
    sendResponse({ ok: false, error: "INVALID_QUERY" });
    return false;
  }
  const url = new URL("https://www.google.com/search");
  url.search = new URLSearchParams({ q: query, hl: "ko", start: String(page * 10) });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  (async () => {
    try {
      const stored = await chrome.storage.local.get({ [SETTINGS_KEY]: null });
      if (stored[SETTINGS_KEY]?.enabled === false || stored[SETTINGS_KEY]?.googleSearchEnabled === false) throw new Error("DISABLED");
      const response = await fetch(url, { credentials: "omit", redirect: "follow", signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP_${response.status}`);
      const final = new URL(response.url);
      if (final.origin !== url.origin || final.pathname !== "/search") throw new Error("GOOGLE_REDIRECT");
      if (!response.headers.get("content-type")?.includes("text/html")) throw new Error("INVALID_RESPONSE");
      const html = await response.text();
      if (html.length > 3000000) throw new Error("RESPONSE_TOO_LARGE");
      sendResponse({ ok: true, html });
    } catch (e) {
      sendResponse({ ok: false, error: e?.message || "FETCH_FAILED" });
    } finally { clearTimeout(timer); }
  })();
  return true;
});
