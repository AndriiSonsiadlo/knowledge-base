import { Glyph } from "@site/src/components/Diagram";
import { useId, useRef, useState } from "react";

// <Simulator /> — parameters on the left, a live view on the right.
//
// The page declares the knobs (`params`) and passes a function as the child;
// the function receives the current values and returns any JSX: a <Diagram>,
// an inline SVG, a table, or <SimBars>. Everything is computed during render
// from props, so the server HTML is the default state and hydration matches.
//
// Usage in markdown (global MDX components, no import):
//   <Simulator
//     title="Amdahl's law"
//     params={[
//       { id: "p", label: "Parallel fraction", min: 0, max: 1, step: 0.05, value: 0.9 },
//       { id: "n", label: "Cores", min: 1, max: 64, value: 8 },
//     ]}>
//     {({ p, n }) => (
//       <SimBars items={[{ label: "Speedup", value: 1 / (1 - p + p / n), max: 20, format: (v) => `${v.toFixed(2)}x` }]} />
//     )}
//   </Simulator>
//
// A param with `options: [{ value, label }]` renders as a select instead of a slider.
// A param with `kind: "bits"` renders a row of toggle buttons, one per bit, MSB
// first; its value is an unsigned integer below 2^width (`width` up to 32).
// Optional `fields: [{ label, bits }]` (MSB first, summing to `width`) labels and
// tints groups of bits, e.g. the sign / exponent / fraction of a float.
// A param with `kind: "text"` renders a text box; its value is the string.
// <SimBits value width fields highlight> draws the same bit row read-only in a view.

function initial(params) {
  return Object.fromEntries(params.map((p) => [p.id, p.value]));
}

function show(p, v) {
  if (p.kind === "bits" && !p.format)
    return `0x${(v >>> 0)
      .toString(16)
      .toUpperCase()
      .padStart(Math.ceil(p.width / 4), "0")}`;
  if (p.kind === "text" && !p.format)
    return `${[...v].length} code point${[...v].length === 1 ? "" : "s"}`;
  if (p.options) return p.options.find((o) => o.value === v)?.label ?? v;
  if (p.format) return p.format(v);
  return `${v}${p.unit ? ` ${p.unit}` : ""}`;
}

function SimulatorBody({
  title,
  caption,
  accent = "green",
  params = [],
  children,
}) {
  const uid = useId();
  const [values, setValues] = useState(() => initial(params));
  const set = (id, v) => setValues((s) => ({ ...s, [id]: v }));
  const view = typeof children === "function" ? children(values) : children;
  const dirty = params.some((p) => values[p.id] !== p.value);

  return (
    <section className="kb-sim" data-accent={accent} aria-label={title}>
      {title && <div className="kb-sim__title">{title}</div>}
      <div className="kb-sim__body">
        <fieldset className="kb-sim__params">
          <legend className="kb-sim__legend">Parameters</legend>
          {params.map((p) => {
            const id = `${uid}-${p.id}`;
            const v = values[p.id];
            return (
              <div key={p.id} className="kb-sim__param">
                {p.kind === "bits" ? (
                  <div className="kb-sim__label">
                    <span id={`${id}-label`}>{p.label}</span>
                    <output className="kb-sim__value">{show(p, v)}</output>
                  </div>
                ) : (
                  <label htmlFor={id} className="kb-sim__label">
                    <span>{p.label}</span>
                    <output htmlFor={id} className="kb-sim__value">
                      {show(p, v)}
                    </output>
                  </label>
                )}
                {p.kind === "bits" ? (
                  <BitToggles
                    id={id}
                    width={p.width}
                    fields={p.fields}
                    value={v}
                    onChange={(nv) => set(p.id, nv)}
                  />
                ) : p.kind === "text" ? (
                  <input
                    id={id}
                    className="kb-sim__text"
                    type="text"
                    value={v}
                    maxLength={p.maxLength ?? 64}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(e) => set(p.id, e.target.value)}
                  />
                ) : p.options ? (
                  <select
                    id={id}
                    className="kb-sim__select"
                    value={String(v)}
                    onChange={(e) => {
                      const o = p.options.find(
                        (x) => String(x.value) === e.target.value,
                      );
                      set(p.id, o ? o.value : e.target.value);
                    }}
                  >
                    {p.options.map((o) => (
                      <option key={String(o.value)} value={String(o.value)}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={id}
                    className="kb-sim__range"
                    type="range"
                    min={p.min ?? 0}
                    max={p.max ?? 100}
                    step={p.step ?? 1}
                    value={v}
                    aria-valuetext={String(show(p, v))}
                    onChange={(e) => set(p.id, Number(e.target.value))}
                  />
                )}
                {p.hint && <div className="kb-sim__hint">{p.hint}</div>}
              </div>
            );
          })}
          {params.length > 0 && (
            <button
              type="button"
              className="kb-sim__reset"
              disabled={!dirty}
              onClick={() => setValues(initial(params))}
            >
              <Glyph name="rotate-ccw" className="kb-kit__icon" />
              <span>Reset</span>
            </button>
          )}
        </fieldset>
        <div className="kb-sim__view">{view}</div>
      </div>
      {caption && <div className="kb-sim__caption">{caption}</div>}
    </section>
  );
}

// Keyed on the param ids and initial values, so changed params reset the state.
export default function Simulator(props) {
  const key = (props.params ?? []).map((p) => `${p.id}=${p.value}`).join("&");
  return <SimulatorBody key={key} {...props} />;
}

// Labelled horizontal bars for a Simulator view. Widths animate with CSS
// (instantly under reduced motion). `highlight` draws a bar in the accent.
// Labels must be unique within one SimBars (they are the React keys).
export function SimBars({ items = [], unit = "" }) {
  return (
    <ul className="kb-sim__bars">
      {items.map((it) => {
        const max = it.max ?? 1;
        const pct = Math.max(0, Math.min(100, (it.value / max) * 100));
        const text = it.format
          ? it.format(it.value)
          : `${Number.isInteger(it.value) ? it.value : it.value.toFixed(2)}${unit || it.unit ? ` ${it.unit ?? unit}` : ""}`;
        return (
          <li key={it.label} className="kb-sim__bar">
            <span className="kb-sim__bar-label">{it.label}</span>
            <span className="kb-sim__bar-track">
              <span
                className={`kb-sim__bar-fill${it.highlight ? " is-accent" : ""}`}
                style={{ width: `${pct}%` }}
              />
            </span>
            <span className="kb-sim__bar-value">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

// Splits `width` bits into labelled groups, MSB first. Without `fields`, one
// unlabelled group per nibble so long rows stay readable.
function groupsOf(width, fields) {
  if (fields?.length) return fields;
  const out = [];
  for (let left = width; left > 0; left -= 4)
    out.push({ bits: Math.min(4, left) });
  return out;
}

function bitAt(value, i) {
  return i >= 32 ? 0 : Math.floor(value / 2 ** i) % 2;
}

// Bit row with one toggle button per bit. The row is a toolbar: Tab reaches it,
// Left/Right move between bits, Space/Enter flips one.
function BitToggles({ id, width = 8, fields, value, onChange }) {
  const refs = useRef([]);
  // Roving tab stop: the last bit focused keeps the row's single Tab stop.
  const [focused, setFocused] = useState(width - 1);
  const flip = (i) => {
    const on = bitAt(value, i);
    onChange(on ? value - 2 ** i : value + 2 ** i);
  };
  const onKey = (e, i) => {
    let to = null;
    if (e.key === "ArrowLeft") to = Math.min(width - 1, i + 1);
    if (e.key === "ArrowRight") to = Math.max(0, i - 1);
    if (e.key === "Home") to = width - 1;
    if (e.key === "End") to = 0;
    if (to === null) return;
    e.preventDefault();
    setFocused(to);
    refs.current[to]?.focus();
  };
  let hi = width;
  return (
    <div
      id={id}
      role="toolbar"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-desc`}
      className="kb-sim__bitrow"
    >
      <span id={`${id}-desc`} hidden>
        Bits, most significant first. Arrow keys move, Space flips.
      </span>
      {groupsOf(width, fields).map((g, gi) => {
        const top = hi;
        hi -= g.bits;
        return (
          <span
            key={top}
            className="kb-sim__bitgroup"
            data-field={fields?.length ? gi % 4 : undefined}
          >
            <span className="kb-sim__bitcells">
              {Array.from({ length: g.bits }, (_, k) => {
                const i = top - 1 - k;
                const on = bitAt(value, i);
                return (
                  <button
                    key={i}
                    ref={(el) => {
                      refs.current[i] = el;
                    }}
                    type="button"
                    className={`kb-sim__bit${on ? " is-on" : ""}`}
                    aria-pressed={on === 1}
                    aria-label={`bit ${i}${g.label ? ` (${g.label})` : ""}`}
                    tabIndex={i === focused ? 0 : -1}
                    onFocus={() => setFocused(i)}
                    onClick={() => flip(i)}
                    onKeyDown={(e) => onKey(e, i)}
                  >
                    {on}
                  </button>
                );
              })}
            </span>
            {g.label && <span className="kb-sim__bitlabel">{g.label}</span>}
          </span>
        );
      })}
    </div>
  );
}

// Read-only bit row for a Simulator view. `highlight` is a list of bit indexes
// drawn in the accent (e.g. the bits a mask changed).
export function SimBits({
  value = 0,
  width = 8,
  fields,
  highlight = [],
  label,
}) {
  let hi = width;
  return (
    <div
      className="kb-sim__bitrow is-static"
      role="img"
      aria-label={`${label ? `${label}: ` : ""}${Array.from({ length: width }, (_, k) => bitAt(value, width - 1 - k)).join("")}`}
    >
      {label && <span className="kb-sim__bitname">{label}</span>}
      {groupsOf(width, fields).map((g, gi) => {
        const top = hi;
        hi -= g.bits;
        return (
          <span
            key={top}
            className="kb-sim__bitgroup"
            data-field={fields?.length ? gi % 4 : undefined}
          >
            <span className="kb-sim__bitcells">
              {Array.from({ length: g.bits }, (_, k) => {
                const i = top - 1 - k;
                const on = bitAt(value, i);
                return (
                  <span
                    key={i}
                    className={`kb-sim__bit${on ? " is-on" : ""}${highlight.includes(i) ? " is-hot" : ""}`}
                  >
                    {on}
                  </span>
                );
              })}
            </span>
            {g.label && <span className="kb-sim__bitlabel">{g.label}</span>}
          </span>
        );
      })}
    </div>
  );
}
