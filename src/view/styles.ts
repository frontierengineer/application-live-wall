// Live Wall's own CSS: where things go, and how a tile moves and lights up. Every color, size and duration is a token
// of the Design System, whose stylesheet the view already holds, so the wall follows the person's palette and scheme,
// and with reduced motion, where every duration is nothing, tiles and lights change at once.

// The room between the wall's edge and a tile pushed against it, in pixels.
export const EDGE = 14;

export const css = `
html, body { block-size: 100%; margin: 0; }
body { overflow: hidden; }
main { block-size: 100%; box-sizing: border-box; display: grid; gap: var(--frontier-space-3); padding: var(--frontier-space-4); grid-template: "top" auto "wall" minmax(0, 1fr) "workers" auto / minmax(0, 1fr); }
main > * { margin: 0 !important; min-inline-size: 0; }

header { grid-area: top; }
main > header { display: grid; grid-template: "title add" auto "screens screens" auto "hint hint" auto / minmax(0, 1fr) auto; align-items: center; gap: var(--frontier-space-2) var(--frontier-space-4); }
main > header > * { margin: 0; }
h1 { grid-area: title; font-size: var(--frontier-font-size-heading-2); white-space: nowrap; }
.add { grid-area: add; justify-self: end; }
.hint { grid-area: hint; color: var(--frontier-color-text-muted); max-inline-size: 80ch; }
.news { grid-area: news; display: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: end; color: var(--frontier-color-text-muted); }
.screens { grid-area: screens; display: flex; flex-wrap: wrap; gap: var(--frontier-space-1) var(--frontier-space-2); list-style: none; padding: 0; }
.screens li { display: flex; align-items: center; gap: var(--frontier-space-2); margin: 0; padding: var(--frontier-space-1) var(--frontier-space-3) var(--frontier-space-1) var(--frontier-space-2); border-radius: var(--frontier-radius-pill); background: color-mix(in oklab, var(--by) 16%, transparent); font-size: var(--frontier-font-size-small); animation: arrives calc(var(--frontier-duration-page) * 2) var(--frontier-easing); }
.screens li::before { content: ""; inline-size: 9px; block-size: 9px; border-radius: 50%; background: var(--by); }
.screens .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-inline-size: 22ch; }

.wall { grid-area: wall; position: relative; container-type: size; overflow: hidden; isolation: isolate; border-radius: var(--frontier-radius-large); --edge: ${EDGE}px; --wide: clamp(8.5rem, 26cqi, 18rem); --high: clamp(4.5rem, min(26cqi, 25cqb), 11.5rem); --pad: var(--frontier-space-2) clamp(var(--frontier-space-2), 2.2cqi, var(--frontier-space-5));
  background:
    radial-gradient(circle at center, var(--frontier-color-divider) 1px, transparent 1.5px) 0 0 / 22px 22px,
    radial-gradient(60% 70% at 12% 0%, color-mix(in oklab, var(--frontier-color-swatch-violet) 13%, transparent), transparent),
    radial-gradient(60% 70% at 92% 100%, color-mix(in oklab, var(--frontier-color-swatch-teal) 11%, transparent), transparent),
    var(--frontier-color-surface-sunken); }

.tile { position: absolute; left: 0; top: 0; margin: 0; box-sizing: border-box; inline-size: var(--wide); block-size: var(--high); display: flex; align-items: center; padding: var(--pad);
  translate: calc(var(--edge) + var(--x, 0) * (100cqi - var(--wide) - 2 * var(--edge))) calc(var(--edge) + var(--y, 0) * (100cqb - var(--high) - 2 * var(--edge)));
  rotate: var(--tilt, 0deg);
  border-radius: var(--frontier-radius-large); color: var(--frontier-color-text);
  background: linear-gradient(150deg, color-mix(in oklab, var(--tint) 34%, var(--frontier-color-surface)), color-mix(in oklab, var(--tint) 20%, var(--frontier-color-surface)));
  box-shadow: var(--frontier-shadow-raised), 0 0 0 0 transparent, 0 0 0 0 transparent;
  cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none;
  transition: box-shadow calc(var(--frontier-duration-page) * 3) var(--frontier-easing), scale var(--frontier-duration-page) var(--frontier-easing), opacity var(--frontier-duration-page) var(--frontier-easing); }
.tile[data-new] { animation: arrives calc(var(--frontier-duration-page) * 2) var(--frontier-easing); }
.tile[data-chosen] { box-shadow: var(--frontier-shadow-raised), 0 0 0 2px var(--tint), 0 0 0 0 transparent; }
.tile[data-glows] { box-shadow: var(--frontier-shadow-overlay), 0 0 0 2px var(--by), 0 0 34px 2px color-mix(in oklab, var(--by) 70%, transparent); transition-duration: var(--frontier-duration-hover), var(--frontier-duration-page), var(--frontier-duration-page); }
.tile[data-held] { cursor: grabbing; scale: 1.04; }
.tile[data-gone] { scale: .8; opacity: 0; }
.words { margin: 0; overflow: hidden; max-block-size: 100%; min-block-size: 0; overflow-wrap: anywhere; white-space: pre-wrap; text-wrap: balance; font-weight: 600; line-height: 1.3; }
.tile[data-size="large"] { font-size: var(--frontier-font-size-heading-2); }
.tile[data-size="medium"] { font-size: var(--frontier-font-size-heading-3); }
.tile[data-size="small"] { font-size: var(--frontier-font-size-body); }
.tile[data-size="least"] { font-size: var(--frontier-font-size-small); --pad: var(--frontier-space-1) var(--frontier-space-2); }
.tile[data-writing] .words { visibility: hidden; }
.tile textarea { position: absolute; inset: 0; block-size: 100%; min-block-size: 0; padding: var(--pad); resize: none; border: 0; background: transparent; color: inherit; font: inherit; font-weight: 600; line-height: 1.3; border-radius: inherit; user-select: text; -webkit-user-select: text; }

.flag { position: absolute; left: var(--frontier-space-2); top: 0; translate: 0 -55%; max-inline-size: calc(100% - var(--frontier-space-4)); box-sizing: border-box; padding: 2px var(--frontier-space-2); border-radius: var(--frontier-radius-pill); background: var(--by, transparent); color: var(--frontier-color-background); font-size: var(--frontier-font-size-small); font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0; transition: opacity var(--frontier-duration-page) var(--frontier-easing); }
.flag:empty { display: none; }
.tile[data-glows] .flag { opacity: 1; }

.bar { position: absolute; z-index: 1000; left: 50%; translate: -50% 0; inline-size: max-content; max-inline-size: calc(100% - 2 * var(--edge)); box-sizing: border-box; flex-wrap: wrap; justify-content: center; padding: var(--frontier-space-1); margin: 0; border-radius: var(--frontier-radius-large); background: var(--frontier-color-surface-overlay); box-shadow: var(--frontier-shadow-overlay); transition: opacity var(--frontier-duration-popover) var(--frontier-easing); }
.bar[hidden] { display: none; }
.bar[data-at="bottom"] { bottom: var(--edge); }
.bar[data-at="top"] { top: var(--edge); }
.wall:has([data-held]) .bar { opacity: 0; pointer-events: none; }
@media (max-width: 559px) { .bar hr { flex-basis: 100%; block-size: 0; border: 0; margin: 0; } }
@media (pointer: coarse) { .bar button:not(:has(span)) { inline-size: var(--frontier-control-height-large); block-size: var(--frontier-control-height-large); } }

.workers { grid-area: workers; }
.workers[hidden] { display: none; }
.workers h2 { margin: 0 0 var(--frontier-space-2); font-size: var(--frontier-font-size-heading-4); }
.workers ul { list-style: none; margin: 0; padding: 0; display: flex; gap: var(--frontier-space-3); overflow-x: auto; }
.workers li { margin: 0; flex: 1 0 11rem; min-inline-size: 0; }
.workers h3 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.workers frontier-card { block-size: 100%; box-sizing: border-box; }
.workers li[data-connected="false"] { opacity: .65; }
.workers .state { margin: var(--frontier-space-2) 0 0; color: var(--frontier-color-text-muted); font-size: var(--frontier-font-size-small); }
.workers .state:empty { display: none; }
.workers frontier-sparkline[hidden] { display: none; }

@media (min-width: 760px) {
  main { grid-template: "top top" auto "wall workers" minmax(0, 1fr) / minmax(0, 1fr) 15rem; }
  .workers ul { flex-direction: column; overflow: hidden auto; }
  .workers li { flex: none; }
}
@media (min-width: 560px) {
  main > header { grid-template: "title screens add" auto "hint hint news" auto / auto minmax(0, 1fr) auto; }
  .news { display: block; max-inline-size: 40vw; }
}
/* With little height the tiles come first, and each worker says its two figures in a line. */
@media (max-width: 759px) and (max-height: 560px) {
  main { gap: var(--frontier-space-2); padding: var(--frontier-space-3); }
  .hint, .workers h2, .workers [data-part="plot"] { display: none; }
  .workers frontier-card { padding: var(--frontier-space-2) var(--frontier-space-3); }
  .workers h3 { font-size: var(--frontier-font-size-body); }
}
main[data-acts="false"] .add { display: none; }
main[data-acts="false"] .tile { pointer-events: none; }

@keyframes arrives { from { opacity: 0; scale: .7; } }
`;
