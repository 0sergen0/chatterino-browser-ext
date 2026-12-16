# chatterino-browser-ext

[![Firefox Addon](https://img.shields.io/amo/v/chatterino_native@chatterino.com)][firefox-addon] [![Chrome Addon](https://img.shields.io/chrome-web-store/v/glknmaideaikkmemifbfkhnomoknepka)][chrome-ext]

Browser extension for [Firefox][firefox-addon] and [Chrome][chrome-ext] that provides the currently watched [Twitch.tv][twitch] or [Kick][kick] channel to the [Chatterino 2][chatterino] chat client.

## Features

- Replace [Twitch][twitch]'s native chat with [Chatterino][chatterino] (Windows only).
- Provide the currently watched channel for display in the "watching" split.
- Provide open Twitch and Kick channels to Chatterino so their chats can be kept available in the "watching" split.

Kick channel selection requires a Chatterino build that accepts `type: 'kick'` native messages. When loading this extension unpacked, copy its ID from `chrome://extensions` and add it under **Settings → General → Extra extension IDs** in Chatterino, then restart Chatterino and the browser.

## Contributing

Since this extension doesn't have a build step, you can load the extension directly in your browser.

On Firefox, go to the `about:debugging` page, click on `This Firefox`, click on `Load Temporary Add-on...` and select the `manifest.json` from the `src` folder.

On Chrome, go to `chrome://extensions`, enable `Developer mode` in the top right, click on `Load unpacked` and select the `src` folder from this repository.

We use `prettier` to format the code files. Run `pnpm format` to format all files.

## Communication

This extension uses [native messaging](https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/Native_messaging) to communicate with [Chatterino][chatterino].

Messages are encoded as JSON in the following structure:

```typescript
type NativeMessage =
  | {
      action: 'select';
      type: 'twitch' | 'kick';
      /** If chatterino should attach an instance to the browser */
      attach: boolean;
      attach_fullscreen: boolean;
      /** Name of the Twitch or Kick channel */
      name: string;
      // The following properties are only used on Windows
      winId: string;
      yOffset: number;
      size: {
        x: number;
        pixelRatio: number;
        width: number;
        height: number;
      };
    }
  | {
      action: 'sync';
      twitchChannels: string[];
      kickChannels: string[];
    }
  | {
      action: 'detach';
      winId: number;
    };
```

[chatterino]: https://chatterino.com 'Chatterino 2'
[chrome-ext]: https://chrome.google.com/webstore/detail/chatterino-native-host/glknmaideaikkmemifbfkhnomoknepka 'Chatterino Native Host for Chrome'
[firefox-addon]: https://addons.mozilla.org/firefox/addon/chatterino-native-host/ 'Chatterino Native Host for Firefox'
[twitch]: https://twitch.tv 'Twitch.tv'
[kick]: https://kick.com 'Kick'
