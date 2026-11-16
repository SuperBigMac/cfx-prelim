// Annotations that point at what the current step is talking about: a soft highlighter halo
// (the same colour as the marked phrase in the text) with an ink outline and a short label.
import { d3, C } from "./theme.js";
import { dur } from "./motion.js";

export const HL = "#ffe08a";

// Replace the overlay's contents; returns a fresh group that fades in after `delay` ms.
export function overlay(g, delay = 0) {
  let o = g.select("g.hl-layer");
  if (o.empty()) o = g.append("g").attr("class", "hl-layer");
  o.raise();
  o.interrupt().selectAll("*").remove();
  o.attr("opacity", 0).transition().delay(dur(delay)).duration(dur(350)).attr("opacity", 1);
  return o;
}

function label(o, x, y, text, anchor = "start") {
  const t = o
    .append("text")
    .attr("class", "lab strong")
    .attr("x", x)
    .attr("y", y)
    .attr("text-anchor", anchor)
    .style("font-size", "13px")
    .text(text);
  // a white backing so labels stay readable over marks
  const b = t.node().getBBox();
  o.insert("rect", () => t.node())
    .attr("x", b.x - 4)
    .attr("y", b.y - 2)
    .attr("width", b.width + 8)
    .attr("height", b.height + 4)
    .attr("rx", 3)
    .attr("fill", C.surface)
    .attr("fill-opacity", 0.9);
  return t;
}

export function ring(o, x, y, { r = 13, text, dx = 16, dy = -14, anchor = "start" } = {}) {
  o.append("circle").attr("cx", x).attr("cy", y).attr("r", r).attr("fill", HL).attr("fill-opacity", 0.55).lower();
  o.append("circle").attr("cx", x).attr("cy", y).attr("r", r).attr("fill", "none").attr("stroke", C.ink).attr("stroke-width", 1.5);
  if (text) label(o, x + dx, y + dy, text, anchor);
}

// Vertical bracket at x between y0 and y1, label beside it.
export function bracket(o, x, y0, y1, text, { side = "left" } = {}) {
  const s = side === "left" ? -1 : 1;
  const [a, b] = [Math.min(y0, y1), Math.max(y0, y1)];
  o.append("rect").attr("x", x - 5).attr("y", a).attr("width", 10).attr("height", b - a).attr("fill", HL).attr("fill-opacity", 0.6);
  o.append("path")
    .attr("d", `M${x + 6 * s},${a} H${x} V${b} H${x + 6 * s}`)
    .attr("fill", "none")
    .attr("stroke", C.ink)
    .attr("stroke-width", 1.75);
  label(o, x + 12 * s, (a + b) / 2 + 4, text, side === "left" ? "end" : "start");
}

// Rounded box around a region, label above its top-left (or inside when there's no room).
export function box(o, x0, y0, x1, y1, text, { above = true, anchor = "start" } = {}) {
  const pad = 5;
  o.append("rect")
    .attr("x", x0 - pad)
    .attr("y", y0 - pad)
    .attr("width", x1 - x0 + 2 * pad)
    .attr("height", y1 - y0 + 2 * pad)
    .attr("rx", 6)
    .attr("fill", HL)
    .attr("fill-opacity", 0.28)
    .attr("stroke", C.ink)
    .attr("stroke-width", 1.5);
  if (text) {
    const lx = anchor === "end" ? x1 + pad : x0 - pad;
    label(o, lx, above ? y0 - pad - 6 : y1 + pad + 15, text, anchor);
  }
}

export function clear(g) {
  g.select("g.hl-layer").interrupt().selectAll("*").remove();
}

export { d3 };
