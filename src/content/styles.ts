/**
 * The interface's look. Its blue is the pencil that editors marked page proofs with, since cameras didn't
 * pick it up. These marks stay out of the screenshots too. The page's words are set in a serif, and the
 * reviewer's in the system's sans.
 */
export const STYLES = `
:host {
	all: initial !important;
	position: fixed !important;
	inset: 0 !important;
	z-index: 2147483647 !important;
	display: block !important;
	pointer-events: none !important;
}

.layer {
	--sheet: #fff;
	--wash: #edf5f8;
	--line: #bfd3db;
	--edge: #6f8c98;
	--ink: #10242d;
	--soft: #4a626d;
	--pencil: #0b6e8f;
	--on-pencil: #fff;
	--alarm: #a8321f;
	--shadow: 0 1px 2px #10242d33, 0 8px 28px #10242d33;
	color-scheme: light;
	color: var(--ink);
	font: 14px/1.45 system-ui, sans-serif;
	text-align: start;
}
@media (prefers-color-scheme: dark) {
	.layer {
		--sheet: #1b2f39;
		--wash: #274350;
		--line: #3d5c6a;
		--edge: #8fb0bd;
		--ink: #eaf4f8;
		--soft: #b0c8d2;
		--pencil: #a4dded;
		--on-pencil: #10242d;
		--alarm: #ffb3a3;
		--shadow: 0 1px 2px #0008, 0 8px 28px #0008;
		color-scheme: dark;
	}
}

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.is-hidden { visibility: hidden; }
.shield { display: none; position: fixed; inset: 0; visibility: visible; pointer-events: auto; }
.is-hidden > .shield { display: block; }
.unseen { position: fixed; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }

h2, p, ol, ul, blockquote { margin: 0; padding: 0; }
h2 { font: 600 17px/1.3 ui-rounded, system-ui, sans-serif; }
ol, ul { list-style: none; }
a { color: var(--pencil); font-weight: 600; }

button, select, textarea { margin: 0; color: inherit; font: inherit; }
button {
	min-height: 32px;
	padding: 4px 12px;
	border: 1px solid var(--edge);
	border-radius: 8px;
	background: var(--sheet);
	font: 500 14px/1.4 ui-rounded, system-ui, sans-serif;
	cursor: pointer;
}
button:hover:enabled { background: var(--wash); }
button:disabled { opacity: 0.5; cursor: default; }
.primary { border-color: var(--pencil); background: var(--pencil); color: var(--on-pencil); }
.primary:hover:enabled { background: color-mix(in srgb, var(--pencil) 88%, var(--ink)); }
.danger { border-color: var(--alarm); color: var(--alarm); }
:focus-visible { outline: 3px solid var(--pencil); outline-offset: 2px; }
.primary:focus-visible { outline-color: var(--ink); }
.sheet:focus, .body:focus, .cover:focus { outline: none; }
.sheet:focus-visible { outline: 3px solid var(--pencil); outline-offset: -3px; }

.toolbar, .sheet, .composer, .comment-button { position: fixed; }
.toolbar, .sheet, .composer, .comment-button, .notice, .undo, .hint {
	border: 1px solid var(--line);
	background: var(--sheet);
	box-shadow: var(--shadow);
	pointer-events: auto;
}

.toolbar {
	bottom: 16px;
	left: 50%;
	display: flex;
	gap: 2px;
	max-width: calc(100vw - 16px);
	padding: 5px;
	border-radius: 14px;
	white-space: nowrap;
	transform: translateX(-50%);
}
.toolbar button { min-height: 36px; border-color: transparent; border-radius: 9px; }
.toolbar button[aria-expanded="true"], .toolbar button[aria-pressed="true"] { background: var(--wash); color: var(--pencil); }
@media (max-width: 380px) {
	.toolbar { padding: 4px; }
	.toolbar button { padding: 4px 6px; font-size: 13px; }
	.toolbar .shortcut { display: none; }
}
.toolbar .shortcut { margin-left: 8px; }
.count { font-variant-numeric: tabular-nums; color: var(--pencil); font-weight: 700; }
.close { font-size: 20px; line-height: 1; }

.messages {
	position: fixed;
	right: 8px;
	bottom: 76px;
	left: 8px;
	display: grid;
	gap: 8px;
	justify-items: center;
}
.notice {
	width: max-content;
	max-width: min(420px, calc(100vw - 16px));
	max-height: 40vh;
	overflow: auto;
	padding: 10px 14px;
	border-color: var(--alarm);
	border-radius: 10px;
	color: var(--alarm);
}
.undo { display: flex; gap: 12px; align-items: center; padding: 6px 6px 6px 14px; border-radius: 10px; }
.notice p + p { margin-top: 8px; }

.sheet {
	top: 12px;
	right: 12px;
	width: min(340px, calc(100vw - 24px));
	max-height: calc(100vh - 88px);
	padding: 16px;
	overflow: auto;
	border-radius: 14px;
	overscroll-behavior: contain;
}
.sheet h2 { margin-bottom: 12px; }
.body { display: grid; gap: 12px; justify-items: start; }
.quiet { color: var(--soft); }
.problem { color: var(--alarm); font-weight: 500; }
.done { font-weight: 600; }
.comment, .notice, .problem, .locked li, blockquote, .subject { overflow-wrap: anywhere; }
.comment, .locked li { white-space: pre-wrap; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.shortcut { color: var(--soft); font: 12px/1 system-ui, sans-serif; }

.remark {
	position: relative;
	display: grid;
	gap: 8px;
	padding: 14px 0 14px 32px;
	border-top: 1px solid var(--line);
}
.remark::before { content: attr(data-number); position: absolute; top: 14px; left: 0; }
.remark::before {
	min-width: 22px;
	height: 22px;
	padding: 0 6px;
	border-radius: 11px;
	background: #0b6e8f;
	color: #fff;
	font: 700 12px/22px ui-rounded, system-ui, sans-serif;
	text-align: center;
}
.remark > div { display: grid; gap: 8px; }
.thumbnail { justify-self: start; min-height: 0; padding: 4px; }
.thumbnail canvas { max-height: 72px; border: 0; }
.remark .actions button { min-height: 28px; padding: 2px 10px; font-size: 13px; }

.subject, blockquote { font: 15px/1.45 ui-serif, Georgia, serif; white-space: pre-line; }
.subject {
	display: -webkit-box;
	width: 100%;
	min-height: 0;
	padding: 6px 8px;
	overflow: hidden;
	border-color: transparent;
	background: var(--wash);
	text-align: start;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 4;
}
.subject:hover:enabled { border-color: var(--edge); }
canvas { display: block; max-width: 100%; max-height: 160px; border: 1px solid var(--line); border-radius: 4px; }

.composer {
	display: grid;
	gap: 10px;
	width: min(340px, calc(100vw - 16px));
	padding: 12px;
	border-radius: 14px;
}
.remark .composer { position: static; width: auto; padding: 0; border: 0; background: none; box-shadow: none; }
.about { overflow: hidden; color: var(--soft); text-overflow: ellipsis; white-space: nowrap; }
.question { display: grid; gap: 8px; font-weight: 600; }
.delete { margin-left: auto; }
.switch {
	display: flex;
	gap: 12px;
	align-items: center;
	justify-content: space-between;
	min-height: 32px;
	padding-top: 12px;
	border-top: 1px solid var(--line);
	font-weight: 600;
	cursor: pointer;
}
.quiet + .switch, .remarks:empty + .switch { margin-top: 12px; }
.switch small { display: block; color: var(--soft); font-size: 12px; font-weight: 400; }
.switch input {
	position: relative;
	flex: none;
	width: 42px;
	height: 26px;
	margin: 0;
	border: 1px solid var(--edge);
	border-radius: 13px;
	background: var(--sheet);
	appearance: none;
	cursor: pointer;
}
.switch input::before {
	content: "";
	position: absolute;
	top: 3px;
	left: 3px;
	width: 18px;
	height: 18px;
	border-radius: 50%;
	background: var(--edge);
}
.switch input:checked { border-color: var(--pencil); background: var(--pencil); }
.switch input:checked::before { left: 19px; background: var(--on-pencil); }

.picture-view {
	max-width: calc(100vw - 32px);
	max-height: calc(100vh - 32px);
	padding: 12px;
	overflow: auto;
	border: 1px solid var(--line);
	border-radius: 14px;
	background: var(--sheet);
	color: inherit;
	pointer-events: auto;
}
.picture-view::backdrop { background: #10242d99; }
.picture-view button { margin-bottom: 12px; }
.picture-view canvas { max-height: none; }

blockquote { max-height: 66px; overflow: auto; color: var(--soft); }
textarea, select {
	width: 100%;
	padding: 8px 10px;
	border: 1px solid var(--edge);
	border-radius: 8px;
	background: var(--sheet);
}
textarea { min-height: 76px; resize: vertical; }
textarea::placeholder { color: var(--soft); opacity: 1; }
textarea:focus-visible, select:focus-visible { outline-offset: 0; }
.choice { display: grid; gap: 4px; width: 100%; font-weight: 600; }
.choice select { min-height: 36px; font-weight: 400; }
.locked { width: 100%; border-top: 1px solid var(--line); }
.locked li { padding: 8px 0; border-bottom: 1px solid var(--line); }

.comment-button { border-color: var(--pencil); border-radius: 10px; }

.area-marks { position: fixed; top: 0; left: 0; }
.crop { position: absolute; outline: 1px solid #0b6e8f; box-shadow: 0 0 0 2px #fffc, inset 0 0 0 1px #fffc; }
.crop::before {
	content: "";
	position: absolute;
	inset: -14px;
	--tick: linear-gradient(#0b6e8f, #0b6e8f) no-repeat;
	background:
		var(--tick) 0 12px / 9px 2px, var(--tick) 100% 12px / 9px 2px,
		var(--tick) 0 calc(100% - 12px) / 9px 2px, var(--tick) 100% calc(100% - 12px) / 9px 2px,
		var(--tick) 12px 0 / 2px 9px, var(--tick) calc(100% - 12px) 0 / 2px 9px,
		var(--tick) 12px 100% / 2px 9px, var(--tick) calc(100% - 12px) 100% / 2px 9px;
	filter: drop-shadow(0 0 1px #fff);
}
.crop.current { outline-width: 3px; }
.outline { position: absolute; outline: 2px solid #0b6e8f; box-shadow: 0 0 0 4px #fffc; }
.pin {
	position: fixed;
	min-width: 24px;
	height: 24px;
	min-height: 24px;
	padding: 0 5px;
	border: 0;
	border-radius: 12px 12px 3px 12px;
	background: #0b6e8f;
	box-shadow: 0 0 0 2px #fff, 0 2px 6px 2px #10242d99;
	color: #fff;
	font: 700 12px/24px ui-rounded, system-ui, sans-serif;
	text-align: center;
	pointer-events: auto;
}
.pin:hover:enabled, .pin.current { background: #10242d; }
.pin:focus-visible { outline: 3px solid #0b6e8f; outline-offset: 2px; }
span.pin { pointer-events: none; }

.cover {
	position: fixed;
	inset: 0;
	overflow: hidden;
	cursor: crosshair;
	pointer-events: auto;
	touch-action: none;
	user-select: none;
	-webkit-user-select: none;
}
.cover.is-on-text { cursor: text; }
.drawing-box { box-shadow: 0 0 0 200vmax #10242d59; }
.hint { max-width: min(560px, 100%); padding: 10px 14px; border-radius: 14px; pointer-events: none; }

@media (prefers-reduced-motion: no-preference) {
	.sheet { animation: arrive 140ms ease-out; }
	.switch input::before { transition: left 120ms ease-out; }
	@keyframes arrive { from { transform: translateX(16px); opacity: 0; } }
}
`;
