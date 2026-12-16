const STORAGE_KEY = "panEnabled";
const MENU_ID = "pan-toggle";

function getMenuTitle(enabled) {
  return enabled ? "Pan ✓" : "Pan";
}

function isInjectableUrl(url) {
  if (!url) return false;
  return url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://");
}

async function getPanState() {
  const result = await chrome.storage.local.get({ [STORAGE_KEY]: false });
  return Boolean(result[STORAGE_KEY]);
}

async function rebuildContextMenu(enabled) {
  await new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create(
        {
          id: MENU_ID,
          type: "normal",
          title: getMenuTitle(enabled),
          contexts: ["all"]
        },
        () => {
          void chrome.runtime.lastError;
          resolve();
        }
      );
    });
  });
}

async function updateContextMenu(enabled) {
  await new Promise((resolve) => {
    chrome.contextMenus.update(
      MENU_ID,
      { title: getMenuTitle(enabled) },
      () => {
        if (chrome.runtime.lastError) {
          rebuildContextMenu(enabled).then(resolve);
          return;
        }
        resolve();
      }
    );
  });
}

async function injectIntoTab(tabId) {
  try {
    await chrome.scripting.insertCSS({
      target: { tabId, allFrames: true },
      files: ["pan.css"]
    });
  } catch (_) {}
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["content.js"]
    });
  } catch (_) {}
}

async function syncAllTabs(enabled, injectIfMissing) {
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map(async (tab) => {
      if (!tab.id || !isInjectableUrl(tab.url)) return;
      try {
        await chrome.tabs.sendMessage(tab.id, {
          type: "PAN_SET_STATE",
          enabled
        });
      } catch (_) {
        if (injectIfMissing) {
          await injectIntoTab(tab.id);
          try {
            await chrome.tabs.sendMessage(tab.id, {
              type: "PAN_SET_STATE",
              enabled
            });
          } catch (_) {}
        }
      }
    })
  );
}

chrome.runtime.onInstalled.addListener(async () => {
  const enabled = await getPanState();
  await chrome.storage.local.set({ [STORAGE_KEY]: enabled });
  await rebuildContextMenu(enabled);
  await syncAllTabs(enabled, true);
});

chrome.runtime.onStartup.addListener(async () => {
  const enabled = await getPanState();
  await rebuildContextMenu(enabled);
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== MENU_ID) return;
  const current = await getPanState();
  const next = !current;
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  await updateContextMenu(next);
  await syncAllTabs(next, true);
});
