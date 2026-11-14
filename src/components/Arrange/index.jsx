import { Glyph } from "@site/src/components/Diagram";
import { useRef, useState } from "react";

// <Arrange /> — a retrieval exercise: put shuffled cards in the right order.
//
// `items` is the correct order. With `slots`, each card is matched to the
// fixed label beside it (drag-to-match); without, the order itself is the
// answer (drag-to-order). The shuffle is seeded from the item text, so the
// server and the client render the same starting order.
//
// Usage in markdown (global MDX component, no import):
//   <Arrange title="Order the TCP/IP layers, top to bottom"
//     items={["Application", "Transport", "Internet", "Link"]} />
//
//   <Arrange title="Match each structure to its lookup cost"
//     slots={["Hash table", "Balanced BST", "Linked list"]}
//     items={["O(1) average", "O(log n)", "O(n)"]} />
//
// Mouse / touch: drag a card. Keyboard: Tab to a card, Space to pick it up,
// Arrow Up/Down to move it, Space again to drop. Check marks each position.

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function shuffle(n, seed) {
  const order = Array.from({ length: n }, (_, i) => i);
  let s = seed || 1;
  for (let i = n - 1; i > 0; i--) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const j = s % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  // Never start solved.
  if (n > 1 && order.every((v, i) => v === i)) order.push(order.shift());
  return order;
}

function move(arr, from, to) {
  const out = arr.slice();
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}

function ArrangeBoard({ title, caption, accent = "green", items = [], slots }) {
  const seed = hash(items.join("\u0000"));
  const [order, setOrder] = useState(() => shuffle(items.length, seed));
  const [grabbed, setGrabbed] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [checked, setChecked] = useState(false);
  const [round, setRound] = useState(0);
  const [announce, setAnnounce] = useState("");
  const listRef = useRef(null);
  const cardRefs = useRef([]);

  const correct = order.filter((v, i) => v === i).length;
  const solved = correct === items.length;

  const place = (from, to, focus = true) => {
    if (to < 0 || to >= order.length || to === from) return;
    setOrder((o) => move(o, from, to));
    setChecked(false);
    if (focus) requestAnimationFrame(() => cardRefs.current[to]?.focus());
    return to;
  };

  const grabFrom = useRef(null);
  // Tabbing out of the list drops a picked-up card. (A blur caused by React
  // moving the node has no relatedTarget and is ignored.)
  const onBlur = (e) => {
    const to = e.relatedTarget;
    if (to && !listRef.current?.contains(to)) setGrabbed(null);
  };

  const onKeyDown = (e, pos) => {
    const key = e.key;
    if (key === " " || key === "Enter") {
      e.preventDefault();
      if (grabbed === pos) {
        setGrabbed(null);
        setAnnounce(`Dropped ${items[order[pos]]} at position ${pos + 1}.`);
      } else {
        setGrabbed(pos);
        grabFrom.current = pos;
        setAnnounce(
          `Picked up ${items[order[pos]]}. Use the arrow keys to move it, Space to drop.`,
        );
      }
    } else if (key === "ArrowUp" || key === "ArrowDown") {
      e.preventDefault();
      const to = pos + (key === "ArrowUp" ? -1 : 1);
      if (to < 0 || to >= order.length) return;
      if (grabbed === pos) {
        place(pos, to);
        setGrabbed(to);
        setAnnounce(`${items[order[pos]]} moved to position ${to + 1}.`);
      } else {
        cardRefs.current[to]?.focus();
      }
    } else if (key === "Escape" && grabbed === pos) {
      // Cancel: put the card back where it was picked up.
      const from = grabFrom.current ?? pos;
      place(pos, from);
      setGrabbed(null);
      setAnnounce(
        `Cancelled. ${items[order[pos]]} back at position ${from + 1}.`,
      );
    }
  };

  // Pointer drag: the card follows the pointer; crossing a neighbour's
  // midpoint moves it one slot. Drag position lives in a ref, updated
  // synchronously, so several pointermove events between renders never read a
  // stale slot; state only re-renders the transform. Pointer capture keeps the
  // Move/up listeners sit on window: React re-inserting the moved node in the
  // list releases pointer capture, so card-level listeners would go deaf.
  const dragRef = useRef(null);
  const onPointerDown = (e, pos) => {
    if (e.button !== 0) return;
    dragRef.current = { pos, startY: e.clientY, id: e.pointerId };
    setDragging({ pos, dy: 0 });
    const move = (ev) => {
      if (ev.pointerId === e.pointerId) moveRef.current(ev);
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      onPointerUp();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const me = cardRefs.current[d.pos];
    if (!me) return;
    const h = me.offsetHeight + 8;
    // One event can cover several slots (fast drag, coalesced events).
    for (;;) {
      const dy = e.clientY - d.startY;
      if (dy > h / 2 && d.pos < order.length - 1) {
        place(d.pos, d.pos + 1, false);
        d.pos += 1;
        d.startY += h;
      } else if (dy < -h / 2 && d.pos > 0) {
        place(d.pos, d.pos - 1, false);
        d.pos -= 1;
        d.startY -= h;
      } else break;
    }
    setDragging({ pos: d.pos, dy: e.clientY - d.startY });
  };
  // Latest handler for the window listener (it closes over current `order`).
  const moveRef = useRef(null);
  moveRef.current = onPointerMove;
  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d) cardRefs.current[d.pos]?.focus();
    setDragging(null);
  };

  const reset = () => {
    const next = round + 1;
    setRound(next);
    setOrder(shuffle(items.length, seed + next * 7919));
    setChecked(false);
    setGrabbed(null);
    setAnnounce("Shuffled.");
  };

  const check = () => {
    setChecked(true);
    setAnnounce(
      solved
        ? "All correct."
        : `${correct} of ${items.length} in the right place.`,
    );
  };

  const reveal = () => {
    setOrder(items.map((_, i) => i));
    setChecked(true);
    setGrabbed(null);
    setAnnounce("Answer shown.");
  };

  return (
    <section className="kb-ar" data-accent={accent} aria-label={title}>
      {title && <div className="kb-ar__title">{title}</div>}
      <p className="kb-ar__help">
        Drag the cards, or focus one and press Space, then the arrow keys.
      </p>
      <div className={`kb-ar__board${slots ? " kb-ar__board--match" : ""}`}>
        {slots && (
          <ol className="kb-ar__slots" aria-hidden="true">
            {slots.map((s) => (
              <li key={s} className="kb-ar__slot">
                {s}
              </li>
            ))}
          </ol>
        )}
        <ol className="kb-ar__list" ref={listRef}>
          {order.map((idx, pos) => {
            const ok = idx === pos;
            const isDrag = dragging?.pos === pos;
            const state = checked ? (ok ? "ok" : "bad") : "";
            const label = slots ? `${slots[pos]}: ${items[idx]}` : items[idx];
            return (
              <li key={items[idx]} className="kb-ar__item">
                <button
                  type="button"
                  ref={(el) => {
                    cardRefs.current[pos] = el;
                  }}
                  className={`kb-ar__card${grabbed === pos ? " is-grabbed" : ""}${isDrag ? " is-dragging" : ""}${state ? ` is-${state}` : ""}`}
                  style={
                    isDrag
                      ? { transform: `translateY(${dragging.dy}px)` }
                      : undefined
                  }
                  aria-roledescription="sortable card"
                  aria-label={`${label}, position ${pos + 1} of ${order.length}${grabbed === pos ? ", picked up" : ""}${state === "ok" ? ", correct" : state === "bad" ? ", wrong place" : ""}`}
                  onBlur={onBlur}
                  onKeyDown={(e) => onKeyDown(e, pos)}
                  onPointerDown={(e) => onPointerDown(e, pos)}
                >
                  <Glyph name="grip-vertical" className="kb-ar__grip" />
                  <span className="kb-ar__num">{pos + 1}</span>
                  <span className="kb-ar__text">{items[idx]}</span>
                  {state && (
                    <Glyph
                      name={ok ? "check" : "x"}
                      className={`kb-ar__mark kb-ar__mark--${state}`}
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="kb-ar__controls">
        <button
          type="button"
          className="kb-ar__btn kb-ar__btn--primary"
          onClick={check}
        >
          <Glyph name="check" className="kb-kit__icon" />
          <span>Check</span>
        </button>
        <button type="button" className="kb-ar__btn" onClick={reset}>
          <Glyph name="shuffle" className="kb-kit__icon" />
          <span>Shuffle</span>
        </button>
        <button type="button" className="kb-ar__btn" onClick={reveal}>
          <span>Show answer</span>
        </button>
        <span className="kb-ar__score">
          {checked
            ? solved
              ? "All correct"
              : `${correct} / ${items.length} correct`
            : ""}
        </span>
      </div>
      <div className="kb-ar__live" aria-live="polite">
        {announce}
      </div>
      {caption && <div className="kb-ar__caption">{caption}</div>}
    </section>
  );
}

// Keyed on the items, so changing them (hot reload) starts a fresh board
// instead of indexing a stale order.
export default function Arrange(props) {
  return <ArrangeBoard key={(props.items ?? []).join("\u0000")} {...props} />;
}
