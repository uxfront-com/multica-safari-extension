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
4. Click the button or press ⌃⇧R again, or click **Turn off review mode** in the toolbar, to turn it off.

From Safari 26, you can change the shortcut in **Settings > Extensions**.

Review mode stays on when you reload the page or move to another page of the same site. It ends when the tab leaves the site.

## Review a page

1. **Start comment mode.** Click **Comment** in the toolbar, or press C or ⌥C. An outline shows what a click would comment on, and the page doesn't react until you leave the mode.
2. **Comment on anything.** Click a part of the page, like a button or an image. Drag over text to quote it, and drag from anywhere else to mark an area. With Shift held down, a drag always marks an area. Each remark gets a screenshot, without the toolbar and the marks.
3. **Write your comment.** It opens beside what it's about, and the mode stays on for the next one. Text you haven't saved survives a reload or a move to another page, until you quit Safari. Esc closes the comment, and a second Esc leaves the mode.
4. **Look over your remarks.** Each one has a numbered pin on the page. Click a pin to change or delete its remark, as long as you haven't sent it. After you delete one, you have 8 seconds to bring it back with **Undo** or ⌘Z.
5. **Open the panel.** Click **Remarks**, or press R. It lists the site's remarks by page, this page first, with their screenshots. Click a remark to scroll to its pin, or its comment to change it. A remark from another page opens that page.
6. **Choose where they go.** The first time on a site, click **Send**, then choose a workspace, a project and an agent.
7. **Send them.** The button shows the count and the agent, like **Send 3 to Triager**, and one click sends. One review holds your remarks from every page of the site, and a link opens the agent's chat in Multica.

You can also comment without the mode: select text, then click **Comment** beside it or press C or ⌥C. Or right-click anything and choose **Comment on this**. That turns review mode on if it's off.

**Change**, beside **Send**, opens the workspace, project and agent again. If you have a comment open that isn't saved, **Send** opens them too, and tells you to save it first.

### Labels

Under the agent, you can choose any number of the workspace's issue labels. The review asks the agent to add them to every issue it creates, and their names show beside **Send** until you send. The next review starts with none. Choosing another workspace clears them.

A label that someone deletes in Multica stays in the list, marked "no longer in Multica". Uncheck it, then send.

### Move the panel and the toolbar

The panel stands at the right of the window, and you can drag it by its title to the other side or click **Move to the other side**. R, Esc or **Collapse** folds it into the **Remarks** button.

Drag the toolbar by its grip to the left, the center or the right of the window, or click the grip to move it to the next place. The extension remembers all of this for each site.

In a window under 700px wide, the panel is a sheet above the toolbar. It takes half the window at most, and it has no sides.

### What the agent gets

The agent also gets each page's address and title, your browser and its version, the size of the window, its pixel ratio, and whether you use light or dark colors.

### Use the keyboard

Everything works from the keyboard too. In comment mode, the arrow keys choose an element: left and right for the ones beside it, down for what it holds and up for what holds it. Return comments on it. To mark an area, press Shift and an arrow key for a box, move it with the arrow keys, size it with Shift and the arrow keys, and press Return.

⌘↩ saves a comment.

In the panel, the up and down arrow keys move between remarks, and the page scrolls to each one. Return changes a remark, and Delete removes it.

In the toolbar, the left and right arrow keys move between buttons. Each button shows its name and its shortcut when you point at it or move to it. If Tab skips buttons, press ⌥Tab, or turn on **Press Tab to highlight each item on a webpage** in Safari's settings, under **Advanced**.

C and R do nothing while you type in a field. If a site uses those letters for its own shortcuts, turn off **Letter shortcuts** at the end of the panel. ⌥C keeps working.

### What's out of reach

Some parts of a page are out of reach for now:

- **What's inside a frame or a web component** can't be quoted or chosen piece by piece. A click there comments on all of it, and you can mark an area in it. A frame in an open menu or another popover gets the click instead, so mark an area that starts beside the frame.
- **A menu that closes when you click elsewhere** closes when you click **Save** too. Its remark is kept, and its pin is back when you open the menu again. ⌘↩ saves without closing it.
- **A modal dialog** blocks the toolbar while it's open, as it blocks the rest of the page.
- **An area inside a part that scrolls on its own** keeps its screenshot, but its mark doesn't follow that part.

## What it can reach

- **Your sign-in.** The extension's native part uses the sign-in the Multica app keeps in `~/.multica`. It can read that folder and can't write to it. The token never leaves the native part, except to Multica.
- **The page.** Safari gives the extension access to a tab when you click its button, press its shortcut or choose **Comment on this**, and only while the tab stays on that site.
- **Your remarks.** They stay in Safari on this Mac until you send them, with their screenshots and small copies of those for the panel, the titles of their pages, and the browser and window you made them in. A comment you haven't saved stays until you quit Safari. A remark you delete is erased at your next change on that site, once 10 seconds have passed.
- **Your choices.** For each site, the extension remembers the workspace, project and agent you last chose, the labels of your next review, and where the panel and the toolbar are.
- **Remarks from before the update** that sends a whole site at once. They move to the new storage when the extension starts. The old copy stays until your first new review of that site is sent.

## When a send fails

The sheet that **Send** and **Change** open says what happened:

- **Multica refuses it, or can't be reached:** your remarks and labels stay as they were, and you can change them before you send again.
- **The agent or the project is gone:** nothing is sent. Choose another one, then send.
- **A label is gone:** nothing is sent. Uncheck the label, then send.
- **The labels can't be read:** the list says why. Click **Try again**, or send without them.
- **Multica's answer is lost:** the button says **Not confirmed**. The review may have arrived, so its remarks are locked on every page of the site. You can add new ones, and they go in your next review. **Retry** sends the same review again, with the same labels, and Multica keeps it only once. **Start over** unlocks the remarks, but the agent may then get them twice.

If you closed the sheet during the send, a notice above the toolbar tells you.

## Safari checklist

The tests can't click Safari's own button, so a person checks these after a change. Install the extension first, then serve the test pages with `node test/pages/serve.mjs`. Press Ctrl+C to stop it.

1. Turn review mode on and off, on an `https://` page and on `http://localhost:4319/article.html`.
2. Start comment mode on a scrolled page, and mark an area. Compare the image in the panel with the page.
3. Open `http://localhost:4319/parts.html`, start comment mode and click **Add to cart**. The button still reads "Add to cart", and a comment opens beside it. Save it. A pin shows on the button, and the screenshot in the panel has no pin or outline in it.
4. Open `http://localhost:4319/hostile.html`, turn review mode on and press **Try**. It reads `0 of 2 worked`, and `Review mode is on.` below it.
5. Press ⌃⇧R twice on a page. Review mode turns on, then off.
6. With review mode off, select some text, right-click it and choose **Comment on this**. Review mode turns on, and a comment on that text opens.
7. Open the panel, move it to the other side and reload. It's still there, and so are the pins.
8. In a large window, start comment mode and drag with Shift held down from one corner of the window to the opposite one, so the area takes in the whole window. Add one text and one element remark. Click **Change**, choose a label, then send and open the link. All three screenshots are in the chat, and the message names the label. This starts a real agent run.

### Measure speed and memory

After a change to the pictures, the panel or the pins, measure these too. Use a window as large as your display, since that's the slowest case.

1. Open `http://localhost:4319/article.html`, turn review mode on, mark the whole window as an area and save it.
2. In Safari's **Develop** menu, under **Web Extension Background Content**, open Multica Review. Run this in its console, then reload the page. The panel lists 30 remarks, each with the same screenshot.

   ```js
   const key = "site:http://localhost:4319";
   const { [key]: site } = await browser.storage.local.get(key);
   const last = site.remarks.at(-1);
   const from = "image:" + last.id;
   const { [from]: image } = await browser.storage.local.get(from);
   for (let copy = 1; copy < 30; copy += 1) {
   	const id = crypto.randomUUID();
   	site.remarks.push({ ...last, id });
   	await browser.storage.local.set({ ["image:" + id]: image });
   }
   await browser.storage.local.set({ [key]: site });
   ```

3. **Speed.** Record the screen while you mark 10 areas, some small and some of the whole window. From letting go to a comment box you can type in takes 500 ms at most, as the median. The screenshot shows in it within 1 second.
4. **Stability.** Review with the panel open for 20 minutes. Safari doesn't crash, reload the page or say that it uses significant memory.
5. **Memory.** Leave the page alone for 30 seconds. In Activity Monitor, find the process ids of the page and of the extension, and run `footprint -p <pid>` for each. Turn review mode off, reload, and run it for the page again. The first two together are 500 MB at most over the last one.

For the times in the test browser, without Safari's own encoding, run `MEASURE=1 pnpm test:e2e measure --workers=1`. They change with the Mac's load, so take the ones before and after a change close together.

## Contribute

[`AGENTS.md`](./AGENTS.md) has the layout, the commands and the rules.
