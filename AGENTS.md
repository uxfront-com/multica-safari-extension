# Multica Safari Extension

A Safari extension for reviewing web pages: it holds remarks about a page, then sends them to a Multica agent as a chat. It has no store release. Each person builds it and installs it on their own Mac.

This file is the entry point for any agent or new contributor.

## Layout

| Path                    | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/shared/`           | The types that cross between the scripts. `messages.ts` lists every request the content script can make.                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/background/`       | The background script. It holds each site's remarks, last choice and settings, and review mode. It captures the page and sends reviews. `extension.ts` wires it to Safari, `captures.ts` holds each tab's last capture until its picture is read, `entry-points.ts` holds the right-click item, `migrate.ts` moves what earlier versions stored for each page, and the other files take what they use as arguments.                                                                                    |
| `src/content/`          | The script added to a page in review mode. `interface.ts` holds what's open and connects the parts, `comments.ts` holds the comment being written, and `comment-mode.ts` turns pointing at the page into one. `quote.ts` and `element.ts` find a remark's text or element on the page again. `panel.ts` lists the site's remarks, `toolbar.ts` holds the buttons, and `send-panel.ts` sends the review to what's chosen in `choices.ts` and `labels.ts`. Each other file is one part of the interface. |
| `native/MulticaBridge/` | A Swift package, and the only code that reads the sign-in or talks to Multica.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `app/`                  | The Xcode project: the app Safari requires, and an extension that passes messages to `MulticaBridge`. It copies the scripts from `dist/`.                                                                                                                                                                                                                                                                                                                                                              |
| `scripts/`              | `install.sh` builds, signs and installs the app. `build-app.sh` only builds it.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `test/`                 | `unit/` runs in Vitest and `e2e/` in Playwright's WebKit. `support/` holds the stand-ins, and `pages/` the pages both the tests and a person open.                                                                                                                                                                                                                                                                                                                                                     |

## Commands

Run every command from the repository's root, on a Mac with Xcode 27 or later and Node 22 or later.

```bash
pnpm install --frozen-lockfile
pnpm exec playwright install webkit   # once, and after a Playwright update
pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:e2e && swift test --package-path native/MulticaBridge && pnpm build:app CODE_SIGNING_ALLOWED=NO   # the gate
```

No CI runs yet, so the gate is the only check. It can't cover Safari itself: a person runs the [Safari checklist](./README.md#safari-checklist).

While you work, run the part you need:

```bash
pnpm test:unit send                                              # one file, by name
pnpm test:e2e review-mode                                        # builds dist/ first
swift test --package-path native/MulticaBridge --filter Send     # one suite
MEASURE=1 pnpm test:e2e measure --workers=1                      # prints times, which the gate skips
pnpm format                                                      # rewrites the formatting
./scripts/install.sh                                             # replaces the app in ~/Applications and opens it
```

## Rules

- **The token stays in `MulticaBridge`.** It reads the token for each request, and never stores it, logs it or puts it in a reply. Every Multica call goes there too, since Multica's API can change with any update of the server.
- **The native part does six operations** (`Operation.swift`), and refuses anything else. `src/background/native.ts` has the same list in TypeScript, so change both together.
- **Only `src/background/reviews.ts` decides how a send ended:** sent, refused or unconfirmed. The native part reports `delivery` as `refused` only when Multica can't have received the request or answered 4xx.
- **An unconfirmed review never changes.** It's sent again with the same chat, content and submission id, so Multica holds it once.
- **A site has one review and one lock.** Change its record inside `store.exclusive`, since every page of the site shares it. A remark's number is its place in the site's review, on the page and in the message.
- **What a page says goes in a fence.** `message.ts` fences and labels each text a page chooses, like its title or an element's selector, as page content.
- **The interface leaves the page as it found it.** It lives in one closed shadow root, marks text with highlights instead of elements, and takes everything away when review mode ends.
- **No part of the interface is in a screenshot.** `takePicture` in `interface.ts` hides `.layer` and the text marks before it captures, so put every new part inside that layer. They come back once `capture` answers, when Safari has the window. Only then does the comment ask for its `preview` and its `picture`, and Save waits for the picture.
- **The panel shows thumbnails.** A whole window takes 68 MB once it's drawn, so a row asks for `thumbnail`, and only the picture view draws the full `image`.
- **Only what's lost is looked for.** `findRemarks` in `interface.ts` searches the page for the remarks that lost their place, in one walk. A quote whose surrounding words don't match counts as lost, since the right copy may still load. When some stay lost, the timer waits 2 seconds before the next search. A search on every change makes a busy page slow, and `following.spec.ts` counts them.
- **The interface shows over the page's popovers.** `.front` in `interface.ts` is a popover itself, and `comeToFront` puts it over one that opens later. Only comment mode's cover stays under them, since a press on it would close the page's menu. Put a new part in `.front`.
- **The page gets no click in comment mode.** `onModeEvent` in `interface.ts` stops each pointer event at the window before the page's elements hear of it, and hands it to `comment-mode.ts`, also when it's on a popover over the cover, so a listener for the pointer on the cover gets nothing.
- **Only a person can press a button.** Make buttons with `button` in `dom.ts`, which ignores clicks a page's script made.
- **An answer can come back after the page has changed.** An app can move to another page without a reload. Pass each answer to `changed` in `interface.ts`. When it's about a page the person has left, `changed` drops it and reads the site's review again for the page they're on.
- **A notice stays until a person acts.** Tell what went wrong with `fail` in `interface.ts`. Data that arrives on its own never takes a notice away, and two notices about different things show together.
- **Keys are handled in one place,** `onKeyDown` in `interface.ts`. It runs before the page's own listeners and keeps the interface's keys from them, so a listener for keys or typed text on an element inside never runs.
- **A move inside the interface never leaves it.** When the pointer or the focus goes from one part to another, the window gets no event. `pointAt` in `interface.ts` hears both kinds, for the tooltips and the lit pins.
- **A send carries what's saved.** `choose` saves the target and its labels together, and `send` has to name the same ones. Wait for the last `choose` with `settled` in `choices.ts` before a send, or a label chosen just before is lost.
- **The manifest never gets** `externally_connectable`, `web_accessible_resources` or access to every site. A test checks it.
- **Everything here is public.** No real token, server address, workspace name or team id goes in a file, a fixture or a commit.
- **Edit the project file by hand or in Xcode.** Format it with `xcrun xcprojformatter --update "app/Multica Review.xcodeproj"`. A new file in `dist/` has to be added to it.

## Commits and pull requests

Commit subjects and pull request titles follow Conventional Commits, in the imperative and in lower case, like `feat: send a review to an agent`. Scopes are optional: `background`, `content`, `native`, `app`.

## Releases

There are none: no package, no changesets and no store. A merge to `main` publishes nothing.

## Where to look next

- [`README.md`](./README.md): installing, turning the extension on, and the Safari checklist.
- [`src/shared/messages.ts`](./src/shared/messages.ts): start here before you build interface.
