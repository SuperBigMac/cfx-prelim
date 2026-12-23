// The two counts of playing on one chart: the Jamcorder play log at each session, and every
// reading of the piano's own key counter, which misses whole stretches of playing.
import { d3, C, frame, timeAxis, hover, parseDay, yLabel } from "../theme.js";
import { day, thousands } from "../format.js";

const COUNTER = "#b4561e";

export function render(el, data) {
  const pts = data.use.sessions.map((s) => ({ ...s, d: parseDay(s.date) }));
  const counter = data.use.counter.map((s) => ({ ...s, d: parseDay(s.date) }));
  const start = parseDay(data.sessions.timeline.delivered);
  // at the counter's first reading the log had barely begun: without this point the line
  // would suggest steady logging from delivery
  const early = { d: counter[0].d, log: counter[0].plays - data.use.early_unlogged };
  const { g, w, h } = frame(el, { height: 300, margin: { top: 14, right: 16, bottom: 28, left: 70 } });
  const narrow = w < 420;
  const x = d3
    .scaleTime()
    .domain([start, new Date("2026-10-12T00:00")])
    .range([0, w]);
  const y = d3.scaleLinear().domain([0, 3000000]).range([h, 0]);
  const tv = y.ticks(6);
  g.append("g").attr("class", "grid").selectAll("line").data(tv).join("line").attr("x2", w).attr("y1", y).attr("y2", y);
  g.append("g")
    .attr("class", "axis")
    .call(
      d3
        .axisLeft(y)
        .tickValues(tv)
        .tickFormat((v) => (v ? `${v / 1e6}M` : "0"))
        .tickSize(0)
        .tickPadding(8),
    )
    .call((a) => a.select(".domain").remove());
  timeAxis(g, x, h, w);
  yLabel(g, "Notes played", h, 70);

  const path = (data, value, color, dash) =>
    g
      .append("path")
      .attr("d", d3.line().x((d) => x(d.d)).y((d) => y(value(d)))(data))
      .attr("fill", "none")
      .attr("stroke", color)
      .attr("stroke-width", 2.5)
      .attr("stroke-dasharray", dash)
      .attr("stroke-linecap", dash ? "round" : null);
  path([{ d: start, log: 0 }, early, ...pts.slice(0, -1)], (d) => d.log, C.steel, null);
  path(pts.slice(-2), (d) => d.log, C.steel, "2 6");
  path(counter, (d) => d.plays, COUNTER, null);

  const r = narrow ? 4.5 : 6;
  const dots = g
    .append("g")
    .selectAll("circle")
    .data(pts)
    .join("circle")
    .attr("cx", (d) => x(d.d))
    .attr("cy", (d) => y(d.log))
    .attr("r", r)
    .attr("fill", C.steel)
    .attr("stroke", C.surface)
    .attr("stroke-width", 2);
  hover(dots, (d) => `<b>${day(d.date)}</b><br>At least ${thousands(Math.round(d.log / 1000) * 1000)} notes in the play log so far`);
  const readings = g
    .append("g")
    .selectAll("circle")
    .data(counter)
    .join("circle")
    .attr("cx", (d) => x(d.d))
    .attr("cy", (d) => y(d.plays))
    .attr("r", r - 1)
    .attr("fill", C.surface)
    .attr("stroke", COUNTER)
    .attr("stroke-width", 2.5);
  hover(readings, (d) => `<b>${day(d.date)}</b><br>The key counter read ${thousands(d.plays)}`);

  // each line is named directly, where it has room
  const label = (text, date, value, dy, color, anchor) =>
    g
      .append("text")
      .attr("class", "lab strong")
      .attr("x", x(parseDay(date)))
      .attr("y", y(value) + dy)
      .attr("text-anchor", anchor)
      .attr("fill", color)
      .style("fill", color)
      .text(text);
  label("Play log", "2026-03-16", 1513740, -14, C.steel, "end");
  label(narrow ? "Key counter" : "The piano's key counter", "2026-06-20", 471362, 5, COUNTER, "start");

  const api = { g, x, y, w, h, pts };
  el._api = api;
  el.dispatchEvent(new CustomEvent("redrawn"));
  return api;
}
