const ignoredPages = new Set([
  'directory',
  'downloads',
  'friends',
  'inventory',
  'jobs',
  'messages',
  'p',
  'payments',
  'popout',
  'prime',
  'search',
  'settings',
  'store',
  'subscriptions',
  'turbo',
  'videos',
  'wallet',
]);

const ignoredKickPages = new Set([
  'advertising-policy',
  'browse',
  'categories',
  'category',
  'community-guidelines',
  'cookie-policy',
  'dmca-policy',
  'drops',
  'events',
  'following',
  'kick-drops-terms',
  'kicks-usage-policy',
  'leaderboards',
  'login',
  'partner-terms-and-conditions',
  'privacy-policy',
  'search',
  'settings',
  'subscriptions',
  'terms-of-service',
  'verify-new-email',
]);

class AttachedWindows {
  /** @param {number} winID */
  static async isAttached(winID) {
    const windows = await AttachedWindows.#load();
    return winID in windows;
  }

  /** @param {number} winID */
  static async markAttached(winID) {
    const windows = await AttachedWindows.#load();
    windows[winID] = true;
    await AttachedWindows.#save(windows);
  }

  /** @param {number} winID */
  static async markDetatched(winID) {
    const windows = await AttachedWindows.#load();
    delete windows[winID];
    await AttachedWindows.#save(windows);
  }

  /** @returns {Promise<number[]>} */
  static async detachAll() {
    const windows = await AttachedWindows.#load();
    await AttachedWindows.#save({});
    return Object.keys(windows).map(Number);
  }

  /** @returns {Promise<Record<number, boolean>} */
  static #load() {
    return chrome.storage.session
      .get('attachedWindows')
      .then(({ attachedWindows }) => attachedWindows ?? {})
      .catch(() => ({}));
  }

  /** @param {Promise<Record<number, boolean>} attachedWindows */
  static #save(attachedWindows) {
    return chrome.storage.session.set({ attachedWindows }).catch(console.warn);
  }
}

const debugCalls = true;

/**
 * @typedef {{
 *    replaceTwitchChat: boolean
 * }} SettingTypes
 */

class Settings {
  static #defaults = {
    replaceTwitchChat: async () => {
      const platform = await chrome.runtime.getPlatformInfo();
      return platform.os === 'win';
    },
  };

  /**
   * @template {keyof SettingTypes} T
   * @param {T} key
   * @returns {Promise<SettingTypes[T]>}
   */
  static async get(key) {
    const maybeVal = await this.#getOrUndefined(key);
    if (maybeVal === undefined) {
      return await this.#defaults[key]();
    }
    return maybeVal;
  }

  /**
   * @template {keyof SettingTypes} T
   * @param {T} key
   * @returns {Promise<SettingTypes[T] | undefined>}
   */
  static async #getOrUndefined(key) {
    try {
      const settings = await chrome.storage.local.get(key);
      return settings[key];
    } catch (e) {
      console.warn(`Failed to get ${key}`, e);
    }
    return undefined;
  }

  /**
   * @template {keyof SettingTypes} T
   * @param {T} key
   * @param {SettingTypes[T]} value
   */
  static async set(key, value) {
    try {
      await chrome.storage.local.set({ [key]: value });
    } catch (e) {
      console.warn(`Failed to set {key} to`, value);
    }
  }
}

/// return channel type and name if the URL should contain a chat
function matchChannel(url) {
  if (!url) return undefined;

  const [, channelName] =
    url.match(/^https?:\/\/(?:www\.)?twitch\.tv\/(\w+)\/?(?:\?.*)?$/) ?? [];

  if (channelName && !ignoredPages.has(channelName.toLowerCase())) {
    return { type: 'twitch', name: channelName };
  }

  const [, kickChannelName] =
    url.match(/^https?:\/\/(?:www\.)?kick\.com\/([\w.-]+)\/?(?:[?#].*)?$/i) ??
    [];

  if (kickChannelName && !ignoredKickPages.has(kickChannelName.toLowerCase())) {
    return { type: 'kick', name: kickChannelName.toLowerCase() };
  }

  return undefined;
}

function sendChannelSelect(channel, windowId, targetPort = getPort()) {
  if (targetPort && targetPort === port) {
    targetPort.postMessage({
      action: 'select',
      type: channel.type,
      name: channel.name,
      winId: String(windowId),
      version: 0,
    });
  }
}

const appName = 'com.chatterino.chatterino';
let port = null;

// gets the port for communication with chatterino
function getPort() {
  if (port) {
    return port;
  } else {
    // XXX: add cooldown?
    connectPort();

    return port;
  }
}

// connect to port
function connectPort() {
  const connectedPort = chrome.runtime.connectNative(appName);
  port = connectedPort;
  console.debug('port connected');

  connectedPort.onMessage.addListener(msg => {
    if (port !== connectedPort) return;
    if (typeof msg === 'object' && msg.type === 'status') {
      switch (msg.status) {
        case 'app-ready':
          void restoreWatching(connectedPort);
          void syncTabs(true, connectedPort);
          break;
        case 'exiting-host':
          console.info(
            `Native host is exiting: '${msg.reason ?? '<unknown>'}'`,
          );
          break;
        default:
          console.log(msg);
          break;
      }
    } else {
      console.log(msg);
    }
  });
  connectedPort.onDisconnect.addListener(e => {
    console.debug(
      'port disconnected',
      e?.error ?? e ?? chrome.runtime.lastError,
    );

    if (port === connectedPort) port = null;
  });
}

// disconnect from port
function disconnectPort() {
  if (debugCalls) console.log('disconnectPort');

  if (port) {
    port.disconnect();
    port = null;
  }
}

// Read the current selection after asynchronous browser events. A highlighted
// tab can belong to a multi-selection without being the active tab.
async function focusedTab(windowId) {
  const [window, tabs] = await Promise.all([
    chrome.windows.get(windowId),
    chrome.tabs.query({ windowId, active: true }),
  ]).catch(() => [null, []]);
  return window?.focused ? tabs[0] : undefined;
}

async function updateWatching(windowId, expectedTabId) {
  const tab = await focusedTab(windowId);
  if (!tab?.url || (expectedTabId !== undefined && tab.id !== expectedTabId)) {
    return;
  }
  const channel = matchChannel(tab.url);
  if (channel) {
    sendChannelSelect(channel, windowId);
  } else {
    await tryDetach(windowId);
  }
}

chrome.tabs.onActivated.addListener(({ windowId, tabId }) =>
  updateWatching(windowId, tabId),
);

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (tab.active && (change.url || change.status === 'complete')) {
    return updateWatching(tab.windowId, tabId);
  }
});

// tab detached
chrome.tabs.onDetached.addListener(async (tabId, detachInfo) => {
  if (debugCalls) console.log('onDetached');

  await tryDetach(detachInfo.oldWindowId);
});

// tab closed
chrome.windows.onRemoved.addListener(async windowId => {
  if (debugCalls) console.log('onRemoved');

  await tryDetach(windowId);
});

chrome.windows.onFocusChanged.addListener(windowId => {
  if (windowId >= 0) return updateWatching(windowId);
});

function isFirefox() {
  // Only Firefox has browser.*
  return typeof browser !== 'undefined';
}

async function calcDisplayScaleFactor(tabId, dpr) {
  const zoom = await chrome.tabs.getZoom(tabId);
  let scaleFactor = dpr / zoom;
  // On Firefox devicePixelRatio is not just zoom * scaleFactor. There seems to
  // be some additional multiplier, which makes sure, that dimensions of the
  // CSS pixel grid are exact integers (ex. with 175% scaling on 1080p dpr is
  // 1.7647).
  //
  // To workaround that, we will assume, that display scaling is set to a
  // multiple of 25%, which is recommend in Windows, and round to that. This
  // will allow us to get the _actual_ zoom level later with that multiplier
  // included, which lines up everything nicely.
  if (isFirefox()) {
    scaleFactor = Math.round(scaleFactor / 0.25) * 0.25;
  }
  return scaleFactor;
}

// receiving messages from the inject script
chrome.runtime.onMessage.addListener((message, sender, callback) => {
  console.log(message);

  switch (message.type) {
    case 'get-setting':
      Settings.get(message.key).then(callback);
      return true;
    case 'set-setting':
      (async () => {
        await Settings.set(message.key, message.value);

        for (const id of await AttachedWindows.detachAll()) {
          // they're already cleared
          await sendDetach(id);
        }
        await updateBadge();
      })();
      break;
    case 'get-os':
      chrome.runtime.getPlatformInfo(info => callback(info.os));

      // We need to return true here so that `callback` will remain valid
      // after this function returns. This behavior is documented here:
      // https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/runtime/onMessage
      return true;
      break;
    case 'location-updated':
      void updateWatching(sender.tab.windowId, sender.tab.id);
      break;
    case 'chat-resized':
      // is tab highlighted
      if (!sender.tab.active) return;

      // is window focused
      chrome.windows.get(sender.tab.windowId, {}, async window => {
        if (!window.focused) return;

        const dpr = message.dpr ?? 1;
        // devicePixelRatio combines both zoom and display scaling set in the
        // system. But the UI elements (sidebars) are unaffected by the zoom
        // level of the tab itself. So we need to separate the two.
        const scaleFactor = await calcDisplayScaleFactor(sender.tab.id, dpr);
        const zoom = dpr / scaleFactor;
        // adjust for sidebars and vertical tabs
        let xOffset = (message.viewportX ?? 0) / scaleFactor;
        let size = {
          x: message.rect.x * zoom + xOffset,
          pixelRatio: 1,
          width: Math.floor(message.rect.width * zoom),
          height: Math.floor(message.rect.height * zoom),
        };

        // attach to window
        await tryAttach(sender.tab, window.state == 'fullscreen', {
          name: matchChannel(sender.tab.url)?.name,
          size: size,
        });
      });
      break;
    case 'detach':
      tryDetach(sender.tab.windowId);
      break;
  }
});

// attach chatterino to a chrome window
async function tryAttach(tab, fullscreen, data) {
  const windowId = tab.windowId;
  console.log('tryAttach ' + windowId);

  data.action = 'select';
  if (await Settings.get('replaceTwitchChat')) {
    if (fullscreen) {
      data.attach_fullscreen = true;
    } else {
      data.attach = true;
    }
  }
  data.type = 'twitch';
  data.winId = '' + windowId;
  data.version = 0;

  const active = await focusedTab(windowId);
  if (active?.id !== tab.id || active.url !== tab.url || !data.name) return;

  let port = getPort();

  if (port) {
    port.postMessage(data);
  }

  await AttachedWindows.markAttached(windowId);
}

/**
 * Detach chatterino from a chrome window
 * @param {number} windowId
 */
async function tryDetach(windowId) {
  if (await AttachedWindows.isAttached(windowId)) {
    sendDetach(windowId);
    await AttachedWindows.markDetatched(windowId);
  }
}

function sendDetach(winID) {
  console.log('sendDetach', { winID });

  const port = getPort();
  if (port) {
    port.postMessage({ action: 'detach', version: 0, winId: winID.toString() });
  }
}

async function updateBadge() {
  chrome.action.setBadgeText({
    text: (await Settings.get('replaceTwitchChat')) ? '' : 'off',
  });
}

function getPreviousTabs() {
  return chrome.storage.session
    .get('previousTabs')
    .then(({ previousTabs }) => new Set(previousTabs ?? []))
    .catch(() => new Set());
}

async function setPreviousTabs(tabs) {
  await chrome.storage.session.set({ previousTabs: [...tabs] });
}

async function syncTabs(force = false, expectedPort = null) {
  function compareTabs(lhs, rhs) {
    if (lhs.size !== rhs.size) {
      return false;
    }

    for (const value of lhs) {
      if (!rhs.has(value)) {
        return false;
      }
    }
    return true;
  }

  let previousTabs = await getPreviousTabs();

  const tabs = await chrome.tabs.query({
    url: ['*://*.twitch.tv/*', '*://*.kick.com/*'],
  });
  const channels = tabs.map(t => matchChannel(t.url)).filter(Boolean);
  const currentTabs = new Set(
    channels.map(channel => `${channel.type}:${channel.name}`),
  );
  if (!force && compareTabs(previousTabs, currentTabs)) {
    return;
  }
  previousTabs = currentTabs;
  const twitchChannels = channels
    .filter(channel => channel.type === 'twitch')
    .map(channel => channel.name);
  const kickChannels = channels
    .filter(channel => channel.type === 'kick')
    .map(channel => channel.name);
  console.log('sending updated tabs:', { twitchChannels, kickChannels });

  // A reply to app-ready must never open another host if its GUI closed
  // while the browser queries were in flight.
  const targetPort = expectedPort ?? getPort();
  if (targetPort && targetPort === port) {
    targetPort.postMessage({ action: 'sync', twitchChannels, kickChannels });
    await setPreviousTabs(previousTabs);
  }
}
syncTabs();

chrome.tabs.onCreated.addListener(() => syncTabs());
chrome.tabs.onRemoved.addListener(() => syncTabs());
chrome.tabs.onUpdated.addListener((id, changeInfo) => {
  if ('url' in changeInfo) {
    syncTabs();
  }
});

// Chatterino requests the current selection when its receiver becomes ready.
// This also runs once when the extension starts.
async function restoreWatching(expectedPort = null) {
  const window = await chrome.windows
    .getLastFocused({ windowTypes: ['normal'] })
    .catch(() => null);
  if (!window) return;
  const tabs = await chrome.tabs.query({ windowId: window.id, active: true });
  const channel = matchChannel(tabs[0]?.url);
  if (channel) {
    if (expectedPort) {
      sendChannelSelect(channel, window.id, expectedPort);
    } else {
      sendChannelSelect(channel, window.id);
    }
  }
}
void restoreWatching();
