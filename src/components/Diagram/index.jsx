import lucideSubset from "@site/src/components/lucide-subset.json";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

// <Diagram /> — a hand-composed box-and-arrow diagram, styled to replace Mermaid for
// architecture, layer, and flow pictures. Everything is real text laid out with CSS,
// so it stays sharp, searchable, theme-aware, and readable by screen readers.
//
// Usage in markdown (all parts are global MDX components, no import):
//   <Diagram title="What the agent can see">
//     <DiagramNode variant="pill" accent>Agent knowledge</DiagramNode>
//     <DiagramArrow label="unseen" icon="eye-off" />
//     <DiagramGroup label="Outside the repo">
//       <DiagramNode icon="file-text" title="Design doc">Lives in Drive.</DiagramNode>
//       <DiagramNode icon="brain" title="Tacit knowledge">Lives in heads.</DiagramNode>
//     </DiagramGroup>
//   </Diagram>
//
// Layout: <Diagram> stacks its children top to bottom. <DiagramGroup> (framed, dotted)
// and <DiagramRow> (unframed) place their children side by side and wrap on narrow
// screens. <DiagramArrow> points down by default; inside a row use direction="right".
//
// Flow mode: <Diagram flow> sends a pulse along every arrow in document order, so
// the reader sees the path a request or packet takes; <DiagramArrow flow> animates
// a single arrow. A pause button appears whenever something moves. Under
// prefers-reduced-motion the pulses are not drawn; flowing arrows are coloured
// with the accent instead, so the path is still marked.

export function Glyph({ name, className = "kb-dg__icon" }) {
  if (!name) return null;
  const data = lucideSubset.icons[name];
  if (!data) return null;
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${data.width ?? lucideSubset.width} ${data.height ?? lucideSubset.height}`}
      aria-hidden="true"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted, build-time icon data
      dangerouslySetInnerHTML={{ __html: data.body }}
    />
  );
}

// Staggers the pulses so they travel the diagram in reading order. Runs after
// hydration only (inline style set on the DOM), so server and client HTML match.
// Computed once on mount: arrows added later (hot reload, content swapped in by
// another component) keep their old index until the Diagram remounts.
function useFlowOrder(ref, enabled, all) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    const arrows = root.querySelectorAll(
      all ? ".kb-dg__arrow" : ".kb-dg__arrow--flow",
    );
    arrows.forEach((a, i) => {
      a.style.setProperty("--kb-dg-flow-i", String(i));
    });
  }, [ref, enabled, all]);
}

export function Diagram({
  title,
  caption,
  accent = "green",
  flow = false,
  children,
}) {
  const ref = useRef(null);
  const [paused, setPaused] = useState(false);
  const [hasFlow, setHasFlow] = useState(flow);
  useEffect(() => {
    if (!flow && ref.current?.querySelector(".kb-dg__arrow--flow"))
      setHasFlow(true);
  }, [flow]);
  useFlowOrder(ref, hasFlow, flow);
  return (
    <figure
      ref={ref}
      className={`kb-dg${flow ? " kb-dg--flow" : ""}`}
      data-accent={accent}
      data-paused={paused || undefined}
      aria-label={title}
    >
      <div className="kb-dg__canvas">
        {title && <div className="kb-dg__title">{title}</div>}
        <div className="kb-dg__stack">{children}</div>
        {hasFlow && (
          <button
            type="button"
            className="kb-dg__flow-toggle"
            aria-pressed={paused}
            onClick={() => setPaused((p) => !p)}
          >
            <Glyph name={paused ? "play" : "pause"} />
            <span>{paused ? "Play flow" : "Pause flow"}</span>
          </button>
        )}
      </div>
      {caption && <figcaption className="kb-dg__caption">{caption}</figcaption>}
    </figure>
  );
}

export function DiagramNode({
  title,
  icon,
  variant = "card",
  accent = false,
  dashed = false,
  children,
}) {
  const cls = [
    "kb-dg__node",
    `kb-dg__node--${variant}`,
    accent && "kb-dg__node--accent",
    dashed && "kb-dg__node--dashed",
  ]
    .filter(Boolean)
    .join(" ");
  if (variant === "pill") {
    return (
      <div className={cls}>
        <Glyph name={icon} />
        <span>{title ?? children}</span>
      </div>
    );
  }
  return (
    <div className={cls}>
      <Glyph name={icon} />
      <div className="kb-dg__node-text">
        {title && <div className="kb-dg__node-title">{title}</div>}
        {children && <div className="kb-dg__node-body">{children}</div>}
      </div>
    </div>
  );
}

// A row that holds right-pointing arrows is a pipeline. If the whole pipeline
// does not fit on one line it switches to a top-to-bottom stack (data-stacked),
// so no arrow ever points into empty space after a wrap. Measured, not guessed:
// rows lay out unwrapped; overflow flips them, and the width they needed is
// remembered so they flip back once the container is wide enough again.
const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function useStackWhenOverflowing() {
  const ref = useRef(null);
  const [stacked, setStacked] = useState(false);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el?.querySelector(".kb-dg__arrow--right")) return undefined;
    let needed = 0;
    const measure = () => {
      if (el.dataset.stacked === "true") {
        if (needed && el.clientWidth >= needed) setStacked(false);
      } else if (el.scrollWidth > el.clientWidth + 1) {
        needed = el.scrollWidth;
        setStacked(true);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, stacked];
}

function Row({ className, children }) {
  const [ref, stacked] = useStackWhenOverflowing();
  return (
    <div ref={ref} className={className} data-stacked={stacked}>
      {children}
    </div>
  );
}

export function DiagramGroup({ label, accent = false, children }) {
  return (
    <div className={`kb-dg__group${accent ? " kb-dg__group--accent" : ""}`}>
      {label && <div className="kb-dg__group-label">{label}</div>}
      <Row className="kb-dg__row">{children}</Row>
    </div>
  );
}

export function DiagramRow({ children }) {
  return <Row className="kb-dg__row kb-dg__row--bare">{children}</Row>;
}

export function DiagramArrow({
  label,
  icon,
  direction = "down",
  dashed = false,
  flow = false,
}) {
  return (
    <div
      className={`kb-dg__arrow kb-dg__arrow--${direction}${dashed ? " kb-dg__arrow--dashed" : ""}${flow ? " kb-dg__arrow--flow" : ""}`}
    >
      <span className="kb-dg__arrow-line">
        <span className="kb-dg__pulse" aria-hidden="true" />
      </span>
      {(label || icon) && (
        <span className="kb-dg__arrow-label">
          <Glyph name={icon} />
          {label && <span>{label}</span>}
        </span>
      )}
      <span className="kb-dg__arrow-line kb-dg__arrow-line--head">
        <span className="kb-dg__pulse kb-dg__pulse--late" aria-hidden="true" />
      </span>
    </div>
  );
}
