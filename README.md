# chatterino-browser-ext

[![Firefox Addon](https://img.shields.io/amo/v/chatterino_native@chatterino.com)][firefox-addon] [![Chrome Addon](https://img.shields.io/chrome-web-store/v/glknmaideaikkmemifbfkhnomoknepka)][chrome-ext]

Browser extension for [Firefox][firefox-addon] and [Chrome][chrome-ext] that provides the currently watched [Twitch.tv][twitch] or [Kick][kick] channel to the [Chatterino 2][chatterino] chat client.

## Features

- Replace [Twitch][twitch]'s native chat with [Chatterino][chatterino] (Windows only).
- Provide the currently watched channel for display in the "watching" split.
- Provide open Twitch and Kick channels to Chatterino so their chats can be kept available in the "watching" split.

Use this extension with [Chatterino7 v0.3.0 or newer from this fork](https://github.com/0sergen0/chatterino7/releases). Its built-in allowlist recognizes the fixed Chromium extension ID, so **Extra Extension IDs** can stay empty.

## Contributing

Run `pnpm build` to prepare the browser packages.

On Firefox, open `about:debugging`, select **This Firefox**, then **Load Temporary Add-on…** and choose `build/firefox/manifest.json`.

In a Chromium-based browser, open its extensions page, enable **Developer mode**, select **Load unpacked**, and choose `build/chrome`.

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
