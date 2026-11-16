// Typical spread of one note's ring time within a day vs. across sessions, for the same notes.
import { d3, C, frame, hover } from "../theme.js";
import { simpleLegend } from "./controls.js";

export function render(el, data, fig) {
  simpleLegend(fig, el, [
    { label: "Same day", color: C.steel },
    { label: "Across sessions", color: C.grey },
  ]);
  const rows = data.wander;
  const rowH = 74;
  const { g, w } = frame(el, { height: rows.length * rowH + 8, margin: { top: 4, right: 52, bottom: 4, left: 0 } });
  const x = d3.scaleLinear().domain([0, 26]).range([0, w]);
  rows.forEach((r, i) => {
    const y0 = i * rowH;
    g.append("text").attr("class", "lab ink").attr("x", 0).attr("y", y0 + 14).style("font-weight", 600).text(r.label);
    const bars = [
      { kind: "Same day", v: r.within, color: C.steel, y: y0 + 22 },
      { kind: "Across sessions", v: r.across, color: C.grey, y: y0 + 44 },
    ];
    const sel = g
      .append("g")
      .selectAll("g")
      .data(bars)
      .join("g");
    sel
      .append("rect")
      .attr("data-bar", 1)
      .attr("x", 0)
      .attr("y", (b) => b.y)
      .attr("width", (b) => Math.max(2, x(b.v)))
      .attr("height", 18)
      .attr("rx", 3)
      .attr("fill", (b) => b.color);
    sel
      .append("text")
      .attr("class", "lab ink")
      .attr("x", (b) => x(b.v) + 6)
      .attr("y", (b) => b.y + 14)
      .style("font-weight", 600)
      .text((b) => `${Math.round(b.v)}%`);
    hover(sel, (b) => `<b>${r.label}</b><br>${b.kind}: spread ${b.v.toFixed(1)}% (half the notes vary more, half less)<br>${r.n_series} note series`);
  });
  const api = { g, x, w, rowH, rows };
  el._api = api;
  el.dispatchEvent(new CustomEvent("redrawn"));
  return api;
}
