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
/* Without the look that a browser gives a popover. */
.front {
	display: block;
	position: fixed;
	inset: 0;
	width: auto;
	height: auto;
	margin: 0;
	padding: 0;
	overflow: visible;
	border: 0;
	background: none;
	color: inherit;
}
[hidden] { display: none !important; }
.is-hidden { visibility: hidden; }
.shield { display: none; position: fixed; inset: 0; visibility: visible; pointer-events: auto; }
.is-hidden > .shield { display: block; }
.unseen { position: fixed; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }

h2, h3, p, ol, ul, blockquote { margin: 0; padding: 0; }
h2 { font: 600 17px/1.3 ui-rounded, system-ui, sans-serif; }
ol, ul { list-style: none; }
a { display: inline-block; padding: 2px 0; color: var(--pencil); font-weight: 600; }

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
.sheet:focus, .panel:focus, .body:focus, .cover:focus { outline: none; }
.sheet:focus-visible, .panel:focus-visible { outline: 3px solid var(--pencil); outline-offset: -3px; }

.composer, .comment-button { position: fixed; }
.toolbar, .panel, .sheet, .composer, .comment-button, .notice, .undo, .hint {
	border: 1px solid var(--line);
	background: var(--sheet);
	box-shadow: var(--shadow);
	pointer-events: auto;
}

.icon {
	flex: none;
	width: 20px;
	height: 20px;
	fill: none;
	stroke: currentColor;
	stroke-linecap: round;
	stroke-linejoin: round;
	stroke-width: 1.75;
	pointer-events: none;
}
.icon-grip, .icon-remarks { stroke-width: 2.25; }
.icon-button {
	display: grid;
	width: 32px;
	padding: 0;
	border-color: transparent;
	place-items: center;
}

/* What's docked at the bottom, in the part of the window that the panel leaves free. */
.dock {
	--panel: 340px;
	position: fixed;
	right: 8px;
	bottom: 16px;
	left: 8px;
	display: flex;
	flex-direction: column;
	gap: 8px;
	align-items: center;
	max-height: calc(100vh - 24px);
}
.layer[data-toolbar="left"] .dock { align-items: start; }
.layer[data-toolbar="right"] .dock { align-items: end; }
.messages { display: grid; flex: none; gap: 8px; justify-items: inherit; max-width: 100%; }
.messages:not(:has(> :not([hidden]))) { display: none; }

.bar { display: flex; flex: none; justify-content: center; width: 100%; container-type: inline-size; }
.layer[data-toolbar="left"] .bar { justify-content: start; }
.layer[data-toolbar="right"] .bar { justify-content: end; }
.toolbar {
	display: flex;
	flex-wrap: wrap;
	gap: 2px;
	align-items: center;
	justify-content: center;
	max-width: 100%;
	padding: 5px;
	border-radius: 24px;
}
.toolbar button {
	display: flex;
	gap: 6px;
	align-items: center;
	justify-content: center;
	min-width: 36px;
	min-height: 36px;
	padding: 4px 8px;
	border-color: transparent;
	border-radius: 18px;
}
.toolbar .grip { min-width: 24px; padding: 0; color: var(--soft); cursor: grab; touch-action: none; }
.toolbar .grip:active { cursor: grabbing; }
.toolbar button[aria-expanded="true"], .toolbar button[aria-pressed="true"] { background: var(--wash); color: var(--pencil); }
.toolbar button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--pencil); }
.toolbar .send { min-width: 0; max-width: 260px; padding: 4px 14px 4px 10px; }
.toolbar .primary { border-color: var(--pencil); }
.send-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toolbar .labels {
	flex-wrap: wrap;
	gap: 2px 10px;
	justify-content: start;
	max-width: 320px;
	max-height: 40vh;
	overflow: auto;
	font-size: 13px;
}
.chip { display: inline-flex; gap: 5px; align-items: center; min-width: 0; text-align: start; overflow-wrap: anywhere; }
.swatch { flex: none; width: 12px; height: 12px; border: 1px solid var(--edge); border-radius: 50%; }
.count { font-variant-numeric: tabular-nums; color: var(--pencil); font-weight: 700; }
/* Beside the send button there's no room, so the names go on a line of their own. */
@container (max-width: 720px) {
	.toolbar .labels { order: -1; flex: 1 0 100%; max-width: 100%; justify-content: center; }
	.toolbar .send { flex: 1 1 0; gap: 4px; min-width: 60px; max-width: max-content; padding: 4px 10px 4px 6px; }
}

.notice {
	width: max-content;
	max-width: min(420px, 100%);
	max-height: 30vh;
	overflow: auto;
	padding: 10px 14px;
	border-color: var(--alarm);
	border-radius: 10px;
	color: var(--alarm);
}
.undo { display: flex; gap: 12px; align-items: center; padding: 6px 6px 6px 14px; border-radius: 10px; }
.notice p + p { margin-top: 8px; }

.panel {
	position: fixed;
	top: 0;
	right: 0;
	bottom: 0;
	display: flex;
	flex-direction: column;
	width: var(--panel);
	border-width: 0 0 0 1px;
}
.layer[data-side="left"] .panel { right: auto; left: 0; border-width: 0 1px 0 0; }
.layer[data-side="left"] .icon-collapse { transform: scaleX(-1); }
.panel header { display: flex; gap: 2px; align-items: center; padding: 8px 8px 8px 0; border-bottom: 1px solid var(--line); }
.panel h2 { flex: 1; padding: 6px 16px; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
.panel h2:active { cursor: grabbing; }
.pages { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.panel h3 {
	position: sticky;
	top: 0;
	z-index: 1;
	padding: 8px 16px;
	border-bottom: 1px solid var(--line);
	background: var(--wash);
	font: 600 13px/1.4 ui-rounded, system-ui, sans-serif;
	overflow-wrap: anywhere;
}
.panel h3 small { display: block; color: var(--ink); font-size: 12px; font-weight: 400; }
.empty { padding: 16px; }
.panel .switch { flex: none; padding: 10px 16px; }

@media (min-width: 700px) {
	.has-panel[data-side="right"] .dock { right: calc(var(--panel) + 8px); }
	.has-panel[data-side="left"] .dock { left: calc(var(--panel) + 8px); }
}
.sheet {
	flex: 0 1 auto;
	width: min(340px, 100%);
	min-height: 0;
	padding: 16px;
	overflow: auto;
	border-radius: 14px;
	overscroll-behavior: contain;
}

@media (max-width: 699.98px) {
	.dock { bottom: 8px; }
	.panel, .layer[data-side="left"] .panel {
		position: static;
		flex: 0 1 auto;
		width: 100%;
		max-height: 50vh;
		border-width: 1px;
		border-radius: 14px;
		overflow: hidden;
	}
	.icon-collapse, .layer[data-side="left"] .icon-collapse { transform: rotate(90deg); }
	.panel h2 { cursor: default; touch-action: auto; }
	.panel header .icon-button:not(.collapse) { display: none; }
	.is-choosing .panel { display: none; }
	.sheet { width: 100%; }
}

.sheet h2 { margin-bottom: 12px; }
.body { display: grid; gap: 12px; justify-items: start; }
.quiet { color: var(--soft); }
.problem { color: var(--alarm); font-weight: 500; }
.done { font-weight: 600; }
.problem, .done, .note { display: flex; gap: 6px; }
.done .icon { color: var(--pencil); }
.note .icon { width: 16px; height: 16px; margin-top: 2px; }
.comment, .notice, .problem, .locked li, blockquote, .subject { overflow-wrap: anywhere; }
.comment, .locked li { white-space: pre-wrap; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.shortcut { color: var(--soft); font: 12px/1 system-ui, sans-serif; }

.remark {
	position: relative;
	display: grid;
	grid-template-columns: 1fr auto 28px;
	gap: 8px;
	align-items: start;
	padding: 12px 8px 12px 48px;
	border-bottom: 1px solid var(--line);
	cursor: pointer;
}
.remark::before {
	content: attr(data-number);
	position: absolute;
	top: 14px;
	left: 14px;
	min-width: 24px;
	height: 24px;
	padding: 0 5px;
	border-radius: 12px 12px 3px 12px;
	background: #0b6e8f;
	color: #fff;
	font: 700 12px/24px ui-rounded, system-ui, sans-serif;
	text-align: center;
}
.remark:hover, .remark.is-lit, .remark.current { background: var(--wash); }
.remark.current { box-shadow: inset 3px 0 var(--pencil); }
.remark.is-lit::before, .remark.current::before { background: #10242d; box-shadow: 0 0 0 2px #fff; }
.remark .quiet { color: var(--soft); }
.remark:hover .quiet, .remark.is-lit .quiet, .remark.current .quiet { color: var(--ink); }
.words { display: grid; gap: 4px; min-width: 0; }
.words .note { font-size: 13px; }
.thumbnail { min-height: 0; padding: 3px; background: var(--sheet); }
.thumbnail canvas { width: 56px; height: 44px; border: 0; object-fit: cover; object-position: left; }
.row-actions { display: grid; gap: 2px; }
.row-actions .icon-button { width: 28px; min-height: 28px; background: none; }
.row-actions .icon-button:hover:enabled { border-color: var(--edge); background: var(--sheet); }
.row-actions .icon { width: 18px; height: 18px; }
@media (hover: hover) {
	.row-actions { opacity: 0; }
	.remark:hover .row-actions, .remark:focus-within .row-actions { opacity: 1; }
}
.remark.is-edited { grid-template-columns: 1fr; cursor: default; }
.is-edited .thumbnail, .is-edited .row-actions { display: none; }

.subject, .comment {
	width: 100%;
	min-height: 24px;
	padding: 2px 4px;
	border-color: transparent;
	border-radius: 6px;
	background: none;
	text-align: start;
}
.subject, blockquote { font: 15px/1.4 ui-serif, Georgia, serif; white-space: pre-line; }
/* A button can't clamp its own lines. */
.clamp {
	display: -webkit-box;
	overflow: hidden;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
}
/* The row that's chosen shows its quote in full. */
.current .clamp { display: block; }
.comment { font: 14px/1.45 system-ui, sans-serif; cursor: text; }
.comment:disabled { opacity: 1; cursor: inherit; }
.subject:hover:enabled, .comment:hover:enabled { background: none; }
.comment:hover:enabled { border-color: var(--edge); background: var(--sheet); }
canvas { display: block; max-width: 100%; max-height: 160px; border: 1px solid var(--line); border-radius: 4px; }

.composer {
	display: grid;
	gap: 10px;
	width: min(340px, calc(100vw - 16px));
	max-height: calc(100vh - 16px);
	padding: 12px;
	overflow: auto;
	border-radius: 14px;
}
.remark .composer { position: static; width: auto; max-height: none; overflow: visible; padding: 0; border: 0; background: none; box-shadow: none; }
.about { overflow: hidden; color: var(--soft); text-overflow: ellipsis; white-space: nowrap; }
.question { display: grid; gap: 8px; font-weight: 600; }
.delete { margin-left: auto; }
.switch {
	display: flex;
	gap: 12px;
	align-items: center;
	justify-content: space-between;
	min-height: 32px;
	border-top: 1px solid var(--line);
	font-weight: 600;
	cursor: pointer;
}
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
/* Safari's own select keeps its own height. The mark is drawn here, since a page can block an image. */
.choice select {
	min-height: 36px;
	padding-right: 32px;
	background:
		linear-gradient(45deg, transparent 50%, var(--soft) 50%) no-repeat right 17px top 15px / 5px 5px,
		linear-gradient(-45deg, transparent 50%, var(--soft) 50%) no-repeat right 12px top 15px / 5px 5px,
		var(--sheet);
	font-weight: 400;
	text-overflow: ellipsis;
	appearance: none;
}
.labels-field { display: grid; gap: 6px; justify-items: start; width: 100%; }
.caption { font-weight: 600; }
.caption small { display: block; color: var(--soft); font-size: 12px; font-weight: 400; }
.label-options {
	width: 100%;
	max-height: 168px;
	overflow: auto;
	border: 1px solid var(--edge);
	border-radius: 8px;
	overscroll-behavior: contain;
}
.label-option { display: flex; gap: 8px; align-items: center; min-height: 32px; padding: 4px 10px; cursor: pointer; }
.label-option:hover { background: var(--wash); }
.label-option input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: var(--pencil); }
.label-option:hover small { color: var(--ink); }
.label-option small { color: var(--soft); font-size: 12px; }
.label-name { min-width: 0; overflow-wrap: anywhere; }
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
/* It moves with the page, and WebKit leaves the ticks it drew before behind unless the mark has its own layer. */
.front > .crop { will-change: transform; }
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
.pin:hover:enabled, .pin.current, .pin.is-lit { background: #10242d; }
.pin:focus-visible { outline: 3px solid #0b6e8f; outline-offset: 2px; }
span.pin { pointer-events: none; }

.tip { position: fixed; max-width: calc(100vw - 16px); padding-bottom: 8px; pointer-events: auto; }
.tip.is-under { padding: 8px 0 0; }
.bubble {
	display: flex;
	gap: 8px;
	max-width: 320px;
	padding: 5px 10px;
	border-radius: 8px;
	background: #10242d;
	box-shadow: 0 0 0 1px #8fb0bd;
	color: #fff;
	font: 500 13px/1.4 ui-rounded, system-ui, sans-serif;
	overflow-wrap: anywhere;
}
.keys { flex: none; color: #a4dded; }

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
.hint { max-width: min(560px, 100%); text-align: center; padding: 10px 14px; border-radius: 14px; pointer-events: none; }

@media (prefers-reduced-motion: no-preference) {
	.sheet, .panel { animation: arrive 140ms ease-out; }
	.switch input::before { transition: left 120ms ease-out; }
	@keyframes arrive { from { opacity: 0; } }
}
`;
