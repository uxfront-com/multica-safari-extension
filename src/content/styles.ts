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
.is-drawing > :not(.cover, .area-marks, .unseen) { display: none; }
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

.toolbar, .sheet, .composer, .comment-button, .notice, .hint {
	position: fixed;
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
.toolbar button[aria-expanded="true"] { background: var(--wash); color: var(--pencil); }
@media (max-width: 380px) {
	.toolbar { padding: 4px; }
	.toolbar button { padding: 4px 6px; font-size: 13px; }
}
.count { font-variant-numeric: tabular-nums; color: var(--pencil); font-weight: 700; }
.close { font-size: 20px; line-height: 1; }

.notice {
	bottom: 76px;
	left: 50%;
	width: max-content;
	max-width: min(420px, calc(100vw - 16px));
	max-height: 40vh;
	overflow: auto;
	padding: 10px 14px;
	border-color: var(--alarm);
	border-radius: 10px;
	color: var(--alarm);
	transform: translateX(-50%);
}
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

.remarks { counter-reset: remark; }
.remark {
	position: relative;
	display: grid;
	gap: 8px;
	padding: 14px 0 14px 32px;
	border-top: 1px solid var(--line);
	counter-increment: remark;
}
.remark::before { content: counter(remark); position: absolute; top: 14px; left: 0; }
.remark::before, .number {
	min-width: 22px;
	height: 22px;
	padding: 0 6px;
	border-radius: 11px;
	background: #a4dded;
	color: #10242d;
	font: 700 12px/22px ui-rounded, system-ui, sans-serif;
	text-align: center;
}
.remark > div { display: grid; gap: 8px; }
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
.crop .number { position: absolute; top: -11px; left: -11px; box-shadow: 0 0 0 1px #0b6e8f; }

.cover { position: fixed; inset: 0; cursor: crosshair; pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; }
.cover:has(.drawing-box[hidden]) { background: #10242d1f; }
.drawing-box { box-shadow: 0 0 0 200vmax #10242d59; }
.hint {
	bottom: 16px;
	left: 50%;
	width: max-content;
	max-width: min(560px, calc(100vw - 16px));
	padding: 10px 14px;
	border-radius: 14px;
	pointer-events: none;
	transform: translateX(-50%);
}

@media (prefers-reduced-motion: no-preference) {
	.sheet { animation: arrive 140ms ease-out; }
	@keyframes arrive { from { transform: translateX(16px); opacity: 0; } }
}
`;
