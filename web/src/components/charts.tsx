// Chart kit: own, tiny, SVG, no dependency. Every chart is a <figure> with a title and a description for screen
// readers, uses theme colours (--chart-1..4), animates its drawing unless the user prefers reduced motion (the global
// reduced-motion rule zeroes CSS animations) and offers its data as a real table through a "Ver tabela" toggle.
import { useId, useState, type ReactNode } from "react";
import { fmtNumber, localeOf } from "../domain/format";
import { useI18n } from "../i18n";

export interface TableData {
  head: string[];
  rows: (string | number)[][];
}

function DataTable({ title, data }: { title: string; data: TableData }) {
  return (
    <table className="league chart-table">
      <caption className="vh">{title}</caption>
      <thead>
        <tr>
          {data.head.map((h, i) => (
            <th key={i} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) =>
              j === 0 ? (
                <th key={j} scope="row">
                  {c}
                </th>
              ) : (
                <td key={j}>{c}</td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Title + accessible description + the picture + the "Ver tabela" toggle that reveals the data as a table. */
export function ChartFrame({
  title,
  desc,
  table,
  children,
  className,
  note,
}: {
  title: string;
  desc: string;
  table: TableData;
  children: ReactNode;
  className?: string;
  /** one visible line under the picture (e.g. "last 12 months; the table has all"); also read after the description */
  note?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <figure
      className={`chart${className ? ` ${className}` : ""}`}
      data-chart="true"
    >
      <figcaption className="chart-title">{title}</figcaption>
      <div
        role="img"
        aria-label={`${title}. ${desc}${note ? ` ${note}` : ""}`}
        className="chart-art"
      >
        {children}
      </div>
      {note && (
        <p className="muted chart-note" style={{ fontSize: "var(--fs-sm)" }}>
          {note}
        </p>
      )}
      <button
        type="button"
        className="btn ghost chart-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? t("chartHideTable") : t("chartShowTable")}
      </button>
      <div id={id} className="table-wrap" hidden={!open}>
        {open && <DataTable title={title} data={table} />}
      </div>
    </figure>
  );
}

const SERIES_VAR = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
];
const seriesColor = (i: number): string => SERIES_VAR[i % SERIES_VAR.length];
const round1 = (n: number): number => Math.round(n * 10) / 10;

/* ------------------------------- LineChart ------------------------------- */

/* Axis geometry. The SVG is scaled by CSS (viewBox 300 wide), so text is measured in viewBox units. The font size must match
   `.chart-tick` in theme/app.css. The estimate is deliberately generous (system fonts differ between phones). */
const TICK_FS = 10.5;
const AXIS_GAP = 6; // space between the value labels and the plot (labels are text-anchor end at padLeft - AXIS_GAP)
const MIN_PAD_L = 30; // the old fixed value: small numbers (form, skill, positions) keep the same look
const MAX_PAD_L = 96; // above this the plot gets too narrow on a 320 px phone: switch to compact numbers ("87,6 M")
const SEPARATOR = /[\s  .,:'’/]/;

/** Estimated width of a tick label, in viewBox units. */
export function tickTextWidth(s: string, fontSize: number = TICK_FS): number {
  let em = 0;
  for (const ch of s)
    em += /[0-9]/.test(ch) ? 0.62 : SEPARATOR.test(ch) ? 0.32 : 0.72;
  return Math.ceil(em * fontSize);
}

/**
 * Y-axis labels: the exact number with thousands separators while it fits in MAX_PAD_L, otherwise the compact form ("87,6 M" / "87.6M"),
 * with just enough decimals for the ticks to stay different. The exact values stay in the table and in the chart description.
 */
export function yTickLabels(ticks: number[], lang: string): string[] {
  const full = ticks.map((v) => fmtNumber(v, lang));
  if (
    Math.max(...full.map((s) => tickTextWidth(s))) + AXIS_GAP + 2 <=
    MAX_PAD_L
  )
    return full;
  let out = full;
  for (const digits of [1, 2, 3]) {
    const nf = new Intl.NumberFormat(localeOf(lang), {
      notation: "compact",
      maximumFractionDigits: digits,
    });
    out = ticks.map((v) => nf.format(v));
    if (new Set(out).size === out.length) break;
  }
  return out;
}

export interface LineSeries {
  name: string;
  values: number[];
}

export interface LineChartProps {
  title: string;
  desc: string;
  /** x labels, one per point (shown when <= 8 points, otherwise first/last). */
  labels: string[];
  series: LineSeries[];
  /** e.g. the average: dashed horizontal line with its label. */
  reference?: { label: string; value: number };
  yMin?: number;
  yMax?: number;
  height?: number;
  /** smaller values at the TOP (league position: 1 = first place) */
  invert?: boolean;
}

export function LineChart({
  title,
  desc,
  labels,
  series,
  reference,
  yMin,
  yMax,
  height = 150,
  invert = false,
}: LineChartProps) {
  const { lang } = useI18n();
  const W = 300;
  const T = 12;
  const B = 24;
  const all = series
    .flatMap((s) => s.values)
    .concat(reference ? [reference.value] : []);
  if (all.length === 0) return null;
  const lo = yMin ?? Math.floor(Math.min(...all) - 1);
  const hi = Math.max(yMax ?? Math.ceil(Math.max(...all) + 1), lo + 1);
  const n = Math.max(...series.map((s) => s.values.length), 1);
  const mid = (lo + hi) / 2;
  const ticks = [lo, hi - lo >= 10 ? Math.round(mid) : round1(mid), hi]; // no decimals on big scales (funds)
  const yLabels = yTickLabels(ticks, lang);
  const showAll = labels.length <= 8;
  // Left padding follows the widest value label (it is drawn right-aligned at L - AXIS_GAP); the end padding follows half of the
  // last x label, which is centred on the last point. The first x label is centred on the first point.
  const firstHalf =
    labels.length > 0 ? Math.ceil(tickTextWidth(labels[0]) / 2) + 1 : 0;
  const L = Math.max(
    MIN_PAD_L,
    firstHalf,
    Math.min(
      MAX_PAD_L,
      Math.max(...yLabels.map((s) => tickTextWidth(s))) + AXIS_GAP + 2,
    ),
  );
  const R = Math.max(
    10,
    labels.length > 0
      ? Math.ceil(tickTextWidth(labels[labels.length - 1]) / 2) + 1
      : 0,
  );
  const x = (i: number) =>
    n === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (n - 1);
  const y = (v: number) =>
    T + ((invert ? v - lo : hi - v) * (height - T - B)) / (hi - lo);
  // x labels: when the plot is narrow (wide y labels, 8 points) show every 2nd/3rd one, always keeping the last, so they never overlap
  const slot = (W - L - R) / Math.max(n - 1, 1);
  const labelW = Math.max(0, ...labels.map((s) => tickTextWidth(s)));
  const step = showAll ? Math.max(1, Math.ceil((labelW + 6) / slot)) : 1;
  const table: TableData = {
    head: ["", ...series.map((s) => s.name)],
    rows: Array.from({ length: n }, (_, i) => [
      labels[i] ?? String(i + 1),
      ...series.map((s) =>
        s.values[i] !== undefined ? fmtNumber(s.values[i], lang) : "–",
      ),
    ]),
  };
  if (reference)
    table.rows.push([
      reference.label,
      ...series.map(() => fmtNumber(reference.value, lang)),
    ]);
  return (
    <ChartFrame title={title} desc={desc} table={table} className="chart-line">
      <svg
        viewBox={`0 0 ${W} ${height}`}
        className="chart-svg"
        focusable="false"
        aria-hidden="true"
      >
        {ticks.map((v, ti) => (
          <g key={v}>
            <line
              x1={L}
              x2={W - R}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--chart-grid)"
              strokeWidth="1"
            />
            <text
              x={L - AXIS_GAP}
              y={y(v) + 3}
              textAnchor="end"
              className="chart-tick"
            >
              {yLabels[ti]}
            </text>
          </g>
        ))}
        {reference && (
          <g>
            <line
              x1={L}
              x2={W - R}
              y1={y(reference.value)}
              y2={y(reference.value)}
              stroke="var(--text-muted)"
              strokeWidth="1.4"
              strokeDasharray="4 3"
            />
            <text
              x={W - R}
              y={y(reference.value) - 3}
              textAnchor="end"
              className="chart-tick"
            >
              {reference.label}
            </text>
          </g>
        )}
        {series.map((s, si) => (
          <g key={s.name} style={{ color: seriesColor(si) }}>
            <path
              className="chart-path draw"
              pathLength={1}
              d={s.values
                .map(
                  (v, i) =>
                    `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`,
                )
                .join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {s.values.map((v, i) => (
              <circle
                key={i}
                cx={x(i)}
                cy={y(v)}
                r="3.2"
                fill="currentColor"
                stroke="var(--surface-1)"
                strokeWidth="1.2"
              />
            ))}
          </g>
        ))}
        {labels.map((lb, i) =>
          (
            showAll
              ? (labels.length - 1 - i) % step === 0
              : i === 0 || i === labels.length - 1
          ) ? (
            <text
              key={i}
              x={x(i)}
              y={height - 7}
              textAnchor="middle"
              className="chart-tick"
            >
              {lb}
            </text>
          ) : null,
        )}
      </svg>
      {series.length > 1 && <ChartLegend names={series.map((s) => s.name)} />}
    </ChartFrame>
  );
}

function ChartLegend({ names }: { names: string[] }) {
  return (
    <ul className="chart-legend">
      {names.map((nm, i) => (
        <li key={nm}>
          <i style={{ background: seriesColor(i) }} aria-hidden="true" />
          {nm}
        </li>
      ))}
    </ul>
  );
}

/* -------------------------------- BarChart -------------------------------- */

export interface BarItem {
  label: string;
  /** one value per series */
  values: number[];
}

export interface BarChartProps {
  title: string;
  desc: string;
  items: BarItem[];
  /** series names (legend + table head); a single series needs only one name */
  series: string[];
  orientation?: "horizontal" | "vertical";
  /** common maximum of the scale (default: the largest value) */
  max?: number;
  /** text after each value, e.g. "%" */
  suffix?: string;
  decimals?: number;
  /** vertical only: draw just the LAST `maxBars` items (most recent on the right). The table still lists all of them. */
  maxBars?: number;
  /** shown (and read by screen readers) only when `maxBars` cut something off */
  note?: string;
}

/* Vertical bars: the SVG is 300 viewBox units wide however many items there are, so text is placed by measuring, never by hope.
   - x labels: every step-th one (step from the widest label and the slot), counted from the LAST item, so the newest is always named;
   - value labels: all of them while the chart is calm (few bars, as before); when crowded only those that do not touch another
     label or a taller bar, tallest bars first (so the maximum is always printed), zeros dropped. The table has every value;
   - big numbers become compact ("47,2 M") when that is shorter than the exact number and the exact one does not fit the bar. */
const LABEL_FIT = 0.88; // tickTextWidth is generous (see TICK_FS); real glyphs are about this much narrower
const CALM_BARS = 10; // up to this many bars (items x series) every value label is drawn, as always
const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(Math.max(v, lo), Math.max(lo, hi));

export function BarChart({
  title,
  desc,
  items,
  series,
  orientation = "horizontal",
  max,
  suffix = "",
  decimals = 0,
  maxBars,
  note,
}: BarChartProps) {
  const { lang } = useI18n();
  const fmt = (v: number) =>
    `${fmtNumber(decimals > 0 ? Number(v.toFixed(decimals)) : Math.round(v), lang)}${suffix}`;
  const top = Math.max(max ?? 0, ...items.flatMap((i) => i.values), 1e-9);
  const table: TableData = {
    head: ["", ...series],
    rows: items.map((i) => [i.label, ...i.values.map(fmt)]),
  };
  if (items.length === 0) return null;

  if (orientation === "vertical") {
    const W = 300;
    const H = 150;
    const padB = 26;
    const padT = 16;
    const cap = maxBars ?? 0;
    const cut = cap > 0 && items.length > cap;
    const shown = cut ? items.slice(-cap) : items;
    const vTop = cut
      ? Math.max(max ?? 0, ...shown.flatMap((i) => i.values), 1e-9)
      : top;
    const slot = W / shown.length;
    const k = series.length;
    const bw = Math.min(26, (slot * 0.8) / k);
    const gap = Math.min(1.5, bw * 0.25); // 1.5 as before; thinner only when the bars themselves are tiny
    const barW = bw - gap;

    // x labels: thinned so that no two touch, counted from the newest
    const widths = shown.map((it) => tickTextWidth(it.label));
    const labelW = Math.max(0, ...widths);
    const step = Math.max(
      1,
      Math.ceil((labelW + 6 + Math.max(0, labelW - slot)) / slot),
    ); // the extra term pays for labels pushed inwards at the two ends

    // value labels
    const valueText = (v: number): string => {
      const exact = fmt(v);
      if (Math.abs(v) < 1000) return exact;
      const compact = `${new Intl.NumberFormat(localeOf(lang), {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(
        decimals > 0 ? Number(v.toFixed(decimals)) : Math.round(v),
      )}${suffix}`;
      const we = tickTextWidth(exact);
      return we > bw && tickTextWidth(compact) < we ? compact : exact;
    };
    const starts = shown.map((_, i) =>
      shown.slice(0, i).reduce((a, it) => a + it.values.length, 0),
    ); // index of each item's first bar in `bars`
    const bars = shown.flatMap((it, i) =>
      it.values.map((v, si) => {
        const cx = slot * i + slot / 2;
        const bx = cx - (bw * k) / 2 + si * bw;
        const h = (v / vTop) * (H - padB - padT);
        const text = valueText(v);
        const w = tickTextWidth(text);
        return {
          v,
          si,
          bx,
          h,
          text,
          w,
          top: H - padB - Math.max(h, v > 0 ? 1 : 0),
          lx: clamp(bx + barW / 2, w / 2, W - w / 2),
          ly: H - padB - h - 3,
        };
      }),
    );
    const crowded =
      shown.length * k > CALM_BARS ||
      Math.max(0, ...bars.map((b) => b.w)) * LABEL_FIT > 1.5 * bw;
    const kept = new Set<number>();
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const inset = Math.min(3, barW / 4);
    bars
      .map((_, idx) => idx)
      .sort((a, b) => bars[b].v - bars[a].v || a - b)
      .forEach((idx) => {
        const b = bars[idx];
        if (crowded) {
          if (b.v <= 0) return;
          const hw = (b.w * LABEL_FIT) / 2;
          const box = {
            x0: b.lx - hw,
            x1: b.lx + hw,
            y0: b.ly - TICK_FS,
            y1: b.ly + 2,
          };
          const touchesLabel = boxes.some(
            (p) =>
              p.x0 < box.x1 + 1.5 &&
              box.x0 < p.x1 + 1.5 &&
              p.y0 < box.y1 &&
              box.y0 < p.y1,
          );
          const touchesBar = bars.some(
            (o, oi) =>
              oi !== idx &&
              o.v > 0 &&
              o.top < box.y1 &&
              o.bx + inset < box.x1 &&
              o.bx + barW - inset > box.x0,
          );
          if (touchesLabel || touchesBar) return;
          boxes.push(box);
        }
        kept.add(idx);
      });
    return (
      <ChartFrame
        title={title}
        desc={desc}
        table={table}
        className="chart-bars"
        note={cut ? note : undefined}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="chart-svg"
          focusable="false"
          aria-hidden="true"
        >
          <line
            x1="0"
            x2={W}
            y1={H - padB}
            y2={H - padB}
            stroke="var(--chart-grid)"
            strokeWidth="1"
          />
          {shown.map((it, i) => {
            const cx = slot * i + slot / 2;
            return (
              <g key={it.label}>
                {it.values.map((_, si) => {
                  const idx = starts[i] + si;
                  const b = bars[idx];
                  return (
                    <g key={si}>
                      <rect
                        className="chart-bar grow-y"
                        x={b.bx}
                        y={b.top}
                        width={barW}
                        height={Math.max(b.h, b.v > 0 ? 1 : 0)}
                        rx="2"
                        fill={seriesColor(si)}
                      />
                      {kept.has(idx) && (
                        <text
                          x={b.lx}
                          y={b.ly}
                          textAnchor="middle"
                          className="chart-tick"
                          data-axis="value"
                        >
                          {b.text}
                        </text>
                      )}
                    </g>
                  );
                })}
                {(shown.length - 1 - i) % step === 0 && (
                  <text
                    x={clamp(cx, widths[i] / 2, W - widths[i] / 2)}
                    y={H - 9}
                    textAnchor="middle"
                    className="chart-tick"
                    data-axis="x"
                  >
                    {it.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {series.length > 1 && <ChartLegend names={series} />}
      </ChartFrame>
    );
  }

  const W = 300;
  const rowH = 14 + series.length * 9 + 8;
  const H = items.length * rowH;
  return (
    <ChartFrame title={title} desc={desc} table={table} className="chart-bars">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        focusable="false"
        aria-hidden="true"
      >
        {items.map((it, i) => {
          const y0 = i * rowH;
          return (
            <g key={it.label}>
              <text x="0" y={y0 + 11} className="chart-label">
                {it.label}
              </text>
              {it.values.map((v, si) => {
                const w = (v / top) * (W - 44);
                const by = y0 + 16 + si * 9;
                return (
                  <g key={si}>
                    <rect
                      x="0"
                      y={by}
                      width={W - 44}
                      height="6"
                      rx="3"
                      fill="var(--surface-3)"
                    />
                    <rect
                      className="chart-bar grow-x"
                      x="0"
                      y={by}
                      width={Math.max(w, v > 0 ? 2 : 0)}
                      height="6"
                      rx="3"
                      fill={seriesColor(si)}
                    />
                    <text
                      x={W}
                      y={by + 6}
                      textAnchor="end"
                      className="chart-tick"
                    >
                      {fmt(v)}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && <ChartLegend names={series} />}
    </ChartFrame>
  );
}

/* -------------------------------- Sparkline -------------------------------- */

/** Tiny trend line for rows and cards. One role="img" with the numbers in its label; no table (the numbers are in the label). */
export function Sparkline({
  values,
  label,
  width = 72,
  height = 22,
}: {
  values: number[];
  label: string;
  width?: number;
  height?: number;
}) {
  const { lang } = useI18n();
  if (values.length === 0) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const x = (i: number) =>
    2 +
    (values.length === 1
      ? (width - 4) / 2
      : (i * (width - 4)) / (values.length - 1));
  const y = (v: number) => 3 + ((hi - v) * (height - 6)) / span;
  const last = values[values.length - 1];
  return (
    <svg
      className="sparkline"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${label}: ${values.map((v) => fmtNumber(v, lang)).join(", ")}`}
    >
      <path
        d={values
          .map(
            (v, i) =>
              `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`,
          )
          .join(" ")}
        fill="none"
        stroke="var(--chart-1)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={x(values.length - 1)}
        cy={y(last)}
        r="2.4"
        fill="var(--chart-1)"
      />
    </svg>
  );
}

/* -------------------------------- StackedBar -------------------------------- */

export type Tone = "win" | "draw" | "loss" | "c1" | "c2" | "c3" | "c4";
export interface StackSegment {
  label: string;
  value: number;
  tone: Tone;
}

/** One bar split into parts (e.g. win / draw / loss %). The legend below repeats the numbers, so colour is never the only cue. */
export function StackedBar({
  title,
  desc,
  segments,
  suffix = "",
}: {
  title: string;
  desc: string;
  segments: StackSegment[];
  suffix?: string;
}) {
  const { lang } = useI18n();
  const total = segments.reduce((a, s) => a + Math.max(0, s.value), 0);
  const fmt = (v: number) => `${fmtNumber(round1(v), lang)}${suffix}`;
  const table: TableData = {
    head: ["", title],
    rows: segments.map((s) => [s.label, fmt(s.value)]),
  };
  return (
    <ChartFrame
      title={title}
      desc={desc}
      table={table}
      className="chart-stacked"
    >
      <div className="stackbar" aria-hidden="true">
        {segments.map((s) => (
          <i
            key={s.label}
            className={`tone-${s.tone}`}
            style={{
              width: `${total === 0 ? 0 : (Math.max(0, s.value) / total) * 100}%`,
            }}
          />
        ))}
      </div>
      <ul className="stack-legend">
        {segments.map((s) => (
          <li key={s.label}>
            <i className={`tone-${s.tone}`} aria-hidden="true" />
            <span>{s.label}</span> <b>{fmt(s.value)}</b>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}
