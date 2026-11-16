// Estimated cumulative plays at each session.
import { d3, C, frame, timeAxis, hover, parseDay } from "../theme.js";
import { day, thousands } from "../format.js";

export function render(el, data) {
  const pts = data.use.sessions.map((s) => ({ ...s, d: parseDay(s.date) }));
  const { g, w, h } = frame(el, { height: 260, margin: { top: 30, right: 16, bottom: 28, left: 52 } });
  const x = d3
    .scaleTime()
    .domain([new Date("2025-11-01T00:00"), new Date("2026-10-12T00:00")])
    .range([0, w]);
  const y = d3.scaleLinear().domain([0, 500000]).range([h, 0]);
  const tv = y.ticks(5);
  g.append("g").attr("class", "grid").selectAll("line").data(tv).join("line").attr("x2", w).attr("y1", y).attr("y2", y);
  g.append("g")
    .attr("class", "axis")
    .call(
      d3
        .axisLeft(y)
        .tickValues(tv)
        .tickFormat((v) => (v ? `${v / 1000}k` : "0"))
        .tickSize(0)
        .tickPadding(8),
    )
    .call((a) => a.select(".domain").remove());
  timeAxis(g, x, h, w);
  g.append("text").attr("class", "lab ink").attr("x", -52).attr("y", -14).text("Notes played since delivery (estimated from the key counter)");
  const line = d3
    .line()
    .x((d) => x(d.d))
    .y((d) => y(d.plays));
  g.append("path").attr("d", line(pts.slice(0, -1))).attr("fill", "none").attr("stroke", C.steel).attr("stroke-width", 2.5);
  g.append("path")
    .attr("d", line(pts.slice(-2)))
    .attr("fill", "none")
    .attr("stroke", C.steel)
    .attr("stroke-width", 2.5)
    .attr("stroke-dasharray", "2 6")
    .attr("stroke-linecap", "round");
  const dots = g
    .append("g")
    .selectAll("circle")
    .data(pts)
    .join("circle")
    .attr("cx", (d) => x(d.d))
    .attr("cy", (d) => y(d.plays))
    .attr("r", w < 520 ? 4.5 : 6)
    .attr("fill", C.steel)
    .attr("stroke", C.surface)
    .attr("stroke-width", 2);
  hover(dots, (d) => `<b>${day(d.date)}</b><br>About ${thousands(Math.round(d.plays / 1000) * 1000)} notes played so far`);
  const api = { g, x, y, w, h, pts };
  el._api = api;
  el.dispatchEvent(new CustomEvent("redrawn"));
  return api;
}
