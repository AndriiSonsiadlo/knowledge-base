import { Glyph } from "@site/src/components/Diagram";
import { useId, useState } from "react";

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

function initial(params) {
  return Object.fromEntries(params.map((p) => [p.id, p.value]));
}

function show(p, v) {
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
                <label htmlFor={id} className="kb-sim__label">
                  <span>{p.label}</span>
                  <output htmlFor={id} className="kb-sim__value">
                    {show(p, v)}
                  </output>
                </label>
                {p.options ? (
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
