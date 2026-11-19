import { Glyph } from "@site/src/components/Diagram";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

// <Trace /> — a step-through animator for an algorithm's state.
//
// Each frame is a snapshot: an array of cells, pointers under cells, which
// cells are active / settled / outside the live range, a few named variables,
// and a one-line note. The reader plays, pauses, steps, or scrubs; cells that
// move between frames slide to their new slot (instant under reduced motion).
//
// Usage in markdown (global MDX component, no import):
//   <Trace title="Insertion sort, pass 2" frames={[
//     { cells: [5, 2, 4, 6], marks: { 1: "i" }, active: [0, 1], note: "Compare 2 with 5." },
//     { cells: [2, 5, 4, 6], marks: { 0: "i" }, done: [0, 1], note: "Swap: 2 moves left." },
//   ]} />
//
// A frame without `cells` keeps the previous frame's cells. Every note is also
// listed in a "All steps as text" disclosure, so search, print and screen
// readers get the whole trace without playing it.
//
// Optional, for machine-level traces (instructions stepping a stack):
//   code={["push rbp", "mov rbp, rsp"]}  a listing shown beside the cells; a
//                                        frame's `line` (0-based) marks the
//                                        instruction that frame just executed.
//   layout="column"                      cells stack top to bottom (a stack
//                                        drawn with high addresses on top).
//   labels={["0x...f8", ...]}            slot captions instead of indexes; a
//                                        frame's own `labels` overrides them.

const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

// Gives every cell a stable id across frames by matching equal values,
// preferring the same slot, so a swap animates as two cells crossing.
export function assignIds(frames) {
  let next = 0;
  let prev = [];
  return frames.map((f) => {
    const cells = f.cells ?? prev.map((c) => c.value);
    const used = new Set();
    const out = cells.map(() => null);
    cells.forEach((v, i) => {
      if (prev[i] && prev[i].value === v) {
        out[i] = prev[i];
        used.add(prev[i].id);
      }
    });
    cells.forEach((v, i) => {
      if (out[i]) return;
      const hit = prev.find((c) => c.value === v && !used.has(c.id));
      if (hit) {
        used.add(hit.id);
        out[i] = hit;
      } else {
        out[i] = { id: next++, value: v };
      }
    });
    prev = out;
    return out;
  });
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export default function Trace({
  title,
  caption,
  accent = "green",
  frames = [],
  speed = 1200,
  code,
  layout = "row",
  labels,
}) {
  // Throwing before the hooks is safe: a throw ends the render, so hook order
  // never differs between two completed renders.
  if (!frames.length) {
    throw new Error(
      `<Trace "${title || "untitled"}"> needs at least one frame`,
    );
  }
  const ids = useMemo(() => assignIds(frames), [frames]);
  const n = frames.length;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const trackRef = useRef(null);
  const posRef = useRef(new Map());
  const codeRef = useRef(null);

  useEffect(() => {
    if (!playing) return undefined;
    if (i >= n - 1) {
      setPlaying(false);
      return undefined;
    }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, n - 1)), speed);
    return () => clearTimeout(t);
  }, [playing, i, n, speed]);

  // FLIP: compare each cell's layout slot with where it was last frame.
  useIsoLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const reduce = prefersReducedMotion();
    const column = layout === "column";
    const seen = new Map();
    for (const el of track.querySelectorAll("[data-cell]")) {
      const id = el.dataset.cell;
      const x = column ? el.offsetTop : el.offsetLeft;
      const old = posRef.current.get(id);
      seen.set(id, x);
      if (reduce || old === undefined || old === x || !el.animate) continue;
      const axis = column ? "translateY" : "translateX";
      el.animate(
        [{ transform: `${axis}(${old - x}px)` }, { transform: "none" }],
        {
          duration: Math.min(350, speed * 0.6),
          easing: "ease-out",
        },
      );
    }
    posRef.current = seen;
  }, [i]);

  // Keep the current instruction visible inside a tall listing. Scrolls the
  // listing box only, never the page.
  const line = frames[i].line;
  useEffect(() => {
    const box = codeRef.current;
    const cur = box?.querySelector(`[data-line="${line}"]`);
    if (!box || !cur || box.scrollHeight <= box.clientHeight) return;
    const top = cur.offsetTop; // the listing is position: relative
    const bottom = box.scrollTop + box.clientHeight;
    if (top < box.scrollTop || top + cur.offsetHeight > bottom)
      box.scrollTop = top - box.clientHeight / 3;
  }, [line]);

  const f = frames[i];
  const cells = ids[i];
  const marks = f.marks ?? {};
  const active = new Set(f.active ?? []);
  const done = new Set(f.done ?? []);
  const [lo, hi] = f.range ?? [0, cells.length - 1];
  const vars = Object.entries(f.vars ?? {});
  const slotLabels = f.labels ?? labels;
  const atEnd = i === n - 1;

  const go = (k) => {
    setPlaying(false);
    setI(Math.max(0, Math.min(n - 1, k)));
  };
  const onKeyDown = (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      go(i + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(i - 1);
    }
  };

  return (
    <section
      className="kb-tr"
      data-accent={accent}
      aria-roledescription="trace"
      aria-label={title}
    >
      {title && <div className="kb-tr__title">{title}</div>}
      <div className={`kb-tr__stage${code ? " kb-tr__stage--code" : ""}`}>
        {code && (
          <ol className="kb-tr__code" aria-label="Code" ref={codeRef}>
            {code.map((line, k) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: a listing is a fixed list
                key={k}
                data-line={k}
                className={`kb-tr__line${k === f.line ? " kb-tr__line--current" : ""}`}
                aria-current={k === f.line ? "step" : undefined}
              >
                <code>{line}</code>
              </li>
            ))}
          </ol>
        )}
        <ol
          className={`kb-tr__track${layout === "column" ? " kb-tr__track--column" : ""}`}
          ref={trackRef}
          aria-label="Cells"
        >
          {cells.map((c, k) => {
            const state = active.has(k)
              ? "active"
              : done.has(k)
                ? "done"
                : k < lo || k > hi
                  ? "out"
                  : "live";
            return (
              <li
                key={c.id}
                data-cell={c.id}
                className={`kb-tr__cell kb-tr__cell--${state}`}
              >
                <span className="kb-tr__value">{String(c.value)}</span>
                <span className="kb-tr__index">{slotLabels?.[k] ?? k}</span>
                <span className="kb-tr__mark">{marks[k] ?? ""}</span>
              </li>
            );
          })}
        </ol>
        {vars.length > 0 && (
          <dl className="kb-tr__vars">
            {vars.map(([k, v]) => (
              <div key={k} className="kb-tr__var">
                <dt>{k}</dt>
                <dd>{String(v)}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="kb-tr__note" aria-live="polite">
          {f.note}
        </p>
      </div>
      {n > 1 && (
        // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys while focus is on the controls inside
        <div className="kb-tr__controls" onKeyDown={onKeyDown}>
          <button
            type="button"
            className="kb-tr__btn"
            onClick={() => go(0)}
            disabled={i === 0}
            aria-label="Restart"
          >
            <Glyph name="rotate-ccw" className="kb-kit__icon" />
          </button>
          <button
            type="button"
            className="kb-tr__btn"
            onClick={() => go(i - 1)}
            disabled={i === 0}
            aria-label="Previous step"
          >
            <Glyph name="chevron-left" className="kb-kit__icon" />
          </button>
          <button
            type="button"
            className="kb-tr__btn kb-tr__btn--play"
            onClick={() => {
              if (atEnd) setI(0);
              setPlaying((p) => !p);
            }}
            aria-pressed={playing}
          >
            <Glyph name={playing ? "pause" : "play"} className="kb-kit__icon" />
            <span>{playing ? "Pause" : atEnd ? "Replay" : "Play"}</span>
          </button>
          <button
            type="button"
            className="kb-tr__btn"
            onClick={() => go(i + 1)}
            disabled={atEnd}
            aria-label="Next step"
          >
            <Glyph name="chevron-right" className="kb-kit__icon" />
          </button>
          <input
            className="kb-tr__scrub"
            type="range"
            min={0}
            max={n - 1}
            value={i}
            onChange={(e) => go(Number(e.target.value))}
            aria-label="Step"
            aria-valuetext={`Step ${i + 1} of ${n}`}
          />
          <span className="kb-tr__counter">
            {i + 1} / {n}
          </span>
        </div>
      )}
      {n > 1 && (
        <details className="kb-tr__all">
          <summary>All steps as text</summary>
          <ol>
            {frames.map((fr, k) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: frames are a fixed list
              <li key={k}>{fr.note}</li>
            ))}
          </ol>
        </details>
      )}
      {caption && <div className="kb-tr__caption">{caption}</div>}
    </section>
  );
}
