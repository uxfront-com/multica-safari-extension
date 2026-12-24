# Multica Safari Extension

Review a web page in Safari, then send your remarks to a [Multica](https://github.com/multica-ai/multica) agent, which creates the issues.

## Install

You need:

- macOS 14 or later, with Safari 17.2 or later and Xcode 27 or later.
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
3. Open a web page, and click the Multica Review button in Safari's toolbar or press ⌃⇧R. A toolbar appears at the bottom of the page.
4. Click the button or press ⌃⇧R again, or click **×** in the toolbar, to turn it off.

From Safari 26, you can change the shortcut in **Settings > Extensions**.

Review mode stays on when you reload the page or move to another page of the same site. It ends when the tab leaves the site.

## Review a page

1. **Comment on text.** Select it, then click **Comment** beside it or press ⌥C. You can also right-click it and choose **Comment on this**, which turns review mode on if it's off.
2. **Comment on an area.** Click **Comment on an area** and drag over it. The screenshot leaves out the toolbar and the marks. Esc cancels.
3. **Look over your remarks.** **Remarks** lists the ones on this page. Each has the number it gets in the review. Click a quote or a screenshot to scroll to its place, and edit or delete any remark you haven't sent.
4. **Send them.** Click **Send**, choose a workspace, a project and an agent, then send. One review holds your remarks from every page of the site, and a link opens the agent's chat in Multica.

The agent also gets each page's address and title, your browser and its version, the size of the window, its pixel ratio, and whether you use light or dark colors.

Everything works from the keyboard too. ⌘↩ saves a comment, and Esc closes what's open. In the toolbar, the left and right arrow keys move between buttons. To draw an area, move the box with the arrow keys, size it with Shift and the arrow keys, and press Return. If Tab skips buttons, press ⌥Tab, or turn on **Press Tab to highlight each item on a webpage** in Safari's settings, under **Advanced**.

Some parts of a page are out of reach for now:

- **Text in a frame or a web component** can't be selected for a comment. Comment on its area instead.
- **A modal dialog** blocks the toolbar while it's open, as it blocks the rest of the page.
- **An area inside a part that scrolls on its own** keeps its screenshot, but its mark doesn't follow that part.

## What it can reach

- **Your sign-in.** The extension's native part uses the sign-in the Multica app keeps in `~/.multica`. It can read that folder and can't write to it. The token never leaves the native part, except to Multica.
- **The page.** Safari gives the extension access to a tab when you click its button, press its shortcut or choose **Comment on this**, and only while the tab stays on that site.
- **Your remarks.** They stay in Safari on this Mac until you send them, with their screenshots, the titles of their pages, and the browser and window you made them in. One you delete is erased at your next change on that site, once 10 seconds have passed.
- **Your choices.** The extension remembers the workspace, project and agent you last sent to from each site.
- **Remarks from before the update** that sends a whole site at once. They move to the new storage when the extension starts. The old copy stays until your first new review of that site is sent.

## When a send fails

- **Multica refuses it, or can't be reached:** your remarks stay as they were, and you can change them before you send again.
- **Multica's answer is lost:** the review may have arrived, so its remarks are locked on every page of the site. You can add new ones, and they go in your next review. **Retry** sends the same review again, and Multica keeps it only once. **Start over** unlocks the remarks, but the agent may then get them twice.

## Safari checklist

The tests can't click Safari's own button, so a person checks these after a change. Install the extension first, then serve the test pages with `node test/pages/serve.mjs`. Press Ctrl+C to stop it.

1. Turn review mode on and off, on an `https://` page and on `http://localhost:4319/article.html`.
2. Draw an area on a scrolled page and compare the image.
3. Open `http://localhost:4319/hostile.html`, turn review mode on and press **Try**. It reads `0 of 2 worked`, and `Review mode is on.` below it.
4. Press ⌃⇧R twice on a page. Review mode turns on, then off.
5. With review mode off, select some text, right-click it and choose **Comment on this**. Review mode turns on, and a comment on that text opens.
6. Send a review with one text and one area remark, and open the link. This starts a real agent run.

## Contribute

[`AGENTS.md`](./AGENTS.md) has the layout, the commands and the rules.
