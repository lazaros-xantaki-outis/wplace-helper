const origin = 'https://wplace.live/';
const busy = new Set();

async function setEnabled(tabId, enabled) {
  const key = String(tabId);
  if (enabled) await chrome.storage.session.set({ [key]: true });
  else await chrome.storage.session.remove(key);
  await chrome.action.setBadgeText({ tabId, text: enabled ? 'ON' : '' }).catch(() => {});
}

chrome.action.onClicked.addListener(async tab => {
  if (!tab.url?.startsWith(origin) || busy.has(tab.id)) return;
  const target = { tabId: tab.id };
  busy.add(tab.id);
  try {
    if ((await chrome.storage.session.get(String(tab.id)))[tab.id]) {
      await chrome.debugger.detach(target);
      await setEnabled(tab.id, false);
    } else {
      await chrome.debugger.attach(target, '1.3');
      await setEnabled(tab.id, true);
    }
  } catch (error) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: 'ERR' });
    console.warn(error);
  } finally {
    busy.delete(tab.id);
  }
});

chrome.debugger.onDetach.addListener(({ tabId }) => {
  if (tabId !== undefined) void setEnabled(tabId, false);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    void chrome.debugger.detach({ tabId }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, sender) => {
  const tabId = sender.tab?.id;
  if (!sender.url?.startsWith(origin) || !sender.tab?.active || sender.frameId !== 0 ||
      !Number.isFinite(message?.x) || !Number.isFinite(message?.y) || busy.has(tabId)) return;
  void click(tabId, message.x, message.y).catch(console.warn);
});

async function click(tabId, x, y) {
  busy.add(tabId);
  try {
    if (!(await chrome.storage.session.get(String(tabId)))[tabId]) return;
    const tab = await chrome.tabs.get(tabId);
    if (!tab.active || !tab.url?.startsWith(origin)) return;
    const target = { tabId };
    const position = { x, y, button: 'left', clickCount: 1 };
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent',
      { ...position, type: 'mousePressed', buttons: 1 });
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent',
      { ...position, type: 'mouseReleased', buttons: 0 });
  } finally {
    busy.delete(tabId);
  }
}
