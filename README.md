# Multica Safari Extension

Review a web page in Safari, then send your remarks to a [Multica](https://github.com/multica-ai/multica) agent, which creates the issues.

The extension is being built. It installs, turns review mode on for a page and shows an empty toolbar. The parts that hold remarks and send them are in place, and the interface to write one comes next.

## Install

You need:

- macOS 14 or later, with Safari and Xcode 27 or later.
- Node 22 or later, and [pnpm](https://pnpm.io/installation).
- An Apple Development certificate. In Xcode, add your Apple Account under **Settings > Accounts**, then create the certificate under **Manage Certificates**.
- The Multica app, signed in on the same Mac.

From the repository's root, run:

```bash
./scripts/install.sh
```

It builds the app, signs it with your certificate, copies it to `~/Applications` and opens it. Your team id goes in `app/Local.xcconfig`, which Git ignores. To update, pull and run it again.

## Turn it on

1. In the window that opens, click **Quit and Open Safari Settings…**. You can also open Safari and go to **Settings > Extensions**.
2. Tick **Multica Review**.
3. Open a web page, and click the Multica Review button in Safari's toolbar. A bar at the bottom of the page says review mode is on.
4. Click the button again to turn it off.

Review mode stays on when you reload the page or move to another page of the same site. It ends when the tab leaves the site.

## What it can reach

- **Your sign-in.** The extension's native part uses the sign-in the Multica app keeps in `~/.multica`. It can read that folder and can't write to it. The token never leaves the native part, except to Multica.
- **The page.** Safari gives the extension access to a tab when you click its button, and only while the tab stays on that site.
- **Your remarks.** They stay in Safari on this Mac until you send them. The extension remembers the workspace, project and agent you last sent to from each site.

## When a send fails

- **Multica refuses it, or can't be reached:** your remarks stay as they were, and you can change them before you send again.
- **Multica's answer is lost:** the review may have arrived, so its remarks are locked. Sending again repeats the same review, and Multica keeps it only once.

## Safari checklist

The tests can't click Safari's own button, so a person checks these after a change. Install the extension first, then serve the test pages with `node test/pages/serve.mjs`. Press Ctrl+C to stop it.

1. Turn review mode on and off, on an `https://` page and on `http://localhost:4319/article.html`.
2. Draw an area on a scrolled page and compare the image. This one needs the interface that comes next.
3. Open `http://localhost:4319/hostile.html`, turn review mode on and press **Try**. It reads `0 of 2 worked`, and `Review mode is on.` below it.
4. Send a review with one text and one area remark, and open the link. This starts a real agent run, and needs the interface that comes next.

## Contribute

[`AGENTS.md`](./AGENTS.md) has the layout, the commands and the rules.
