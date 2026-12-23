# Multica Safari Extension

Review a web page in Safari, then send your remarks to a [Multica](https://github.com/multica-ai/multica) agent.

The extension is being built. For now it does one thing: its button tells you whether it can read the sign-in the Multica app keeps on your Mac.

## Install

You need:

- macOS 14 or later, with Safari and Xcode 27 or later.
- An Apple Development certificate. In Xcode, add your Apple Account under **Settings > Accounts**, then create the certificate under **Manage Certificates**.
- The Multica app, signed in on the same Mac.

From the repository's root, run:

```bash
./scripts/install.sh
```

It builds the app, signs it with your certificate, copies it to `~/Applications` and opens it. Your team id goes in `app/Local.xcconfig`, which Git ignores.

## Turn it on

1. In the window that opens, click **Quit and Open Safari Settings…**. You can also open Safari and go to **Settings > Extensions**.
2. Tick **Multica Review**.
3. Click the Multica Review button in Safari's toolbar.

The button shows `Sign-in found`, or a code and the reason it failed. It never shows your token.

## What it can read

Safari runs the extension's native part in a sandbox. It can read the `~/.multica` folder, can't write to it, and can make outgoing network calls. The token stays in the native part: no reply to the extension's scripts holds it.

## Test

```bash
swift test --package-path native/MulticaBridge
```
