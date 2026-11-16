// Palette, chart scaffolding, tooltip and piano-keyboard geometry shared by all charts.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";

export { d3 };

export const C = {
  ink: "#17212b",
  muted: "#4f5b66",
  rule: "#d5dadf",
  faint: "#eef1f3",
  surface: "#ffffff",
  steel: "#1f5f99",
  grey: "#9aa5af",
};

// String sections in pitch order; colours validated as a categorical set.
export const SECTIONS = [
  { key: "bass", name: "Bass", lo: 21, hi: 40, color: "#b4561e", wound: true },
  { key: "tenor", name: "Tenor", lo: 41, hi: 73, color: "#1f5f99", wound: false },
  { key: "low_treble", name: "Low treble", lo: 74, hi: 91, color: "#118c5e", wound: false },
  { key: "treble", name: "Treble", lo: 92, hi: 108, color: "#8350b0", wound: false },
];
export const SECTION = Object.fromEntries(SECTIONS.map((s) => [s.key, s]));

export const NOTE = (m) => {
  const n = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  return `${n[m % 12]}${Math.floor(m / 12) - 1}`;
};

export const parseDay = (s) => new Date(`${s.slice(0, 10)}T12:00:00`);

// ---------------------------------------------------------------- scaffolding
export function frame(el, { height, margin }) {
  const width = Math.max(280, el.clientWidth);
  d3.select(el).selectAll("svg").remove();
  const svg = d3
    .select(el)
    .append("svg")
    .attr("width", width)
    .attr("height", height)
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("role", "img")
    .attr("aria-label", el.closest("figure")?.getAttribute("aria-label") || "");
  const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);
  return {
    svg,
    g,
    width,
    w: width - margin.left - margin.right,
    h: height - margin.top - margin.bottom,
  };
}

export function timeAxis(g, x, h, w) {
  const ticks = x.ticks(d3.timeMonth.every(w < 520 ? 3 : 2));
  const fmt = (d) => (d.getMonth() === 0 ? d3.timeFormat("%b %Y")(d) : d3.timeFormat("%b")(d));
  g.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${h})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat(fmt).tickSizeOuter(0).tickSize(5));
}

export function percentAxis(g, y, w, { ticks = 5, zero = true } = {}) {
  const tv = y.ticks(ticks);
  g.append("g")
    .attr("class", "grid")
    .selectAll("line")
    .data(tv)
    .join("line")
    .attr("x1", 0)
    .attr("x2", w)
    .attr("y1", y)
    .attr("y2", y);
  g.append("g")
    .attr("class", "axis")
    .call(
      d3
        .axisLeft(y)
        .tickValues(tv)
        .tickFormat((v) => (v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`))
        .tickSize(0)
        .tickPadding(8),
    )
    .call((a) => a.select(".domain").remove());
  if (zero && y.domain()[0] < 0 && y.domain()[1] > 0) {
    g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", w).attr("y1", y(0)).attr("y2", y(0));
  }
}

// Vertical y-axis label: the quantity and unit only (the chart title carries the full sentence).
export function yLabel(g, text, h, marginLeft) {
  return g
    .append("text")
    .attr("class", "lab ink y-label")
    .attr("transform", `translate(${-marginLeft + 13},${h / 2}) rotate(-90)`)
    .attr("text-anchor", "middle")
    .text(text);
}

// ---------------------------------------------------------------- tooltip
const tip = () => document.querySelector(".tooltip");

export function showTip(event, html) {
  const t = tip();
  if (!t) return;
  t.innerHTML = html;
  t.hidden = false;
  const pad = 14;
  const r = t.getBoundingClientRect();
  let x = event.clientX + pad;
  let y = event.clientY + pad;
  if (x + r.width > window.innerWidth - 8) x = event.clientX - r.width - pad;
  if (y + r.height > window.innerHeight - 8) y = event.clientY - r.height - pad;
  t.style.left = `${Math.max(8, x)}px`;
  t.style.top = `${Math.max(8, y)}px`;
}

export function hideTip() {
  const t = tip();
  if (t) t.hidden = true;
}

// Hover and keyboard focus on a selection of marks, with a larger invisible hit area.
export function hover(sel, html) {
  sel
    .attr("tabindex", 0)
    .on("pointerenter pointermove", (e, d) => showTip(e, html(d)))
    .on("pointerleave blur", hideTip)
    .on("focus", function (e, d) {
      const r = this.getBoundingClientRect();
      showTip({ clientX: r.right, clientY: r.top }, html(d));
    });
}

// ---------------------------------------------------------------- keyboard geometry
const BLACK = new Set([1, 3, 6, 8, 10]);
export const isBlack = (m) => BLACK.has(m % 12);

// x positions for the 88 keys (MIDI 21-108) across a given width.
export function keyLayout(width) {
  const whites = [];
  for (let m = 21; m <= 108; m++) if (!isBlack(m)) whites.push(m);
  const ww = width / whites.length;
  const bw = ww * 0.62;
  const keys = [];
  let wi = 0;
  for (let m = 21; m <= 108; m++) {
    if (isBlack(m)) {
      keys.push({ midi: m, black: true, x: wi * ww - bw / 2, w: bw });
    } else {
      keys.push({ midi: m, black: false, x: wi * ww, w: ww });
      wi += 1;
    }
  }
  const byMidi = new Map(keys.map((k) => [k.midi, k]));
  const center = (m) => {
    const k = byMidi.get(m);
    return k.x + k.w / 2;
  };
  // boundary just below key m: a white key's left edge, or the middle of a black key
  const edge = (m) => {
    if (m > 108) return width;
    const k = byMidi.get(m);
    return k.black ? k.x + k.w / 2 : k.x;
  };
  const span = (lo, hi) => [edge(lo), edge(hi + 1)];
  return { keys, ww, center, span };
}

// Draw the keys into g (white first, then black on top). Returns the key selection.
export function drawKeys(g, width, height) {
  const L = keyLayout(width);
  const order = [...L.keys.filter((k) => !k.black), ...L.keys.filter((k) => k.black)];
  return g
    .selectAll("rect.key")
    .data(order)
    .join("rect")
    .attr("class", (k) => `key ${k.black ? "black" : "white"}`)
    .attr("x", (k) => k.x + (k.black ? 0 : 0.5))
    .attr("y", 0)
    .attr("width", (k) => Math.max(0.5, k.w - (k.black ? 0 : 1)))
    .attr("height", (k) => (k.black ? height * 0.62 : height))
    .attr("rx", (k) => (k.black ? 1.5 : 2))
    .attr("fill", (k) => (k.black ? C.ink : C.surface))
    .attr("stroke", (k) => (k.black ? C.ink : C.grey))
    .attr("stroke-width", (k) => (k.black ? 0 : 0.75))
    .style("--i", (k) => k.midi - 21);
}
