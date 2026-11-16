// One session series with its fitted curve: solid over the sessions, dotted across the summer.
import { d3, C, frame, timeAxis, percentAxis, hover, parseDay } from "../theme.js";
import { day, signed } from "../format.js";

export function sessionChart(el, data, { key, label, domain, marks = {} }) {
  const { sessions, fits, timeline } = data.sessions;
  const { g, w, h } = frame(el, { height: 300, margin: { top: 16, right: 18, bottom: 28, left: 52 } });
  const x = d3
    .scaleTime()
    .domain([new Date("2025-11-01T00:00"), new Date("2026-10-12T00:00")])
    .range([0, w]);
  const y = d3.scaleLinear().domain(domain).range([h, 0]);
  percentAxis(g, y, w);
  timeAxis(g, x, h, w);

  const gap = parseDay(timeline.summer_gap[0]);
  const pts = fits[key].map(([d, v]) => [parseDay(d), v]);
  const line = d3
    .line()
    .x((d) => x(d[0]))
    .y((d) => y(d[1]));
  const before = pts.filter((p) => p[0] <= gap);
  const after = pts.filter((p) => p[0] >= gap);
  if (after.length && before.length && after[0][0] > gap) after.unshift(before[before.length - 1]);
  g.append("path").attr("d", line(before)).attr("fill", "none").attr("stroke", C.steel).attr("stroke-width", 2.5);
  g.append("path")
    .attr("d", line(after))
    .attr("fill", "none")
    .attr("stroke", C.steel)
    .attr("stroke-width", 2.5)
    .attr("stroke-dasharray", "2 6")
    .attr("stroke-linecap", "round");

  const r = w < 520 ? 4.5 : 6;
  const dots = g
    .append("g")
    .selectAll("circle")
    .data(sessions)
    .join("circle")
    .attr("cx", (d) => x(parseDay(d.date)))
    .attr("cy", (d) => y(d[key]))
    .attr("r", r)
    .attr("fill", (d) => (marks[d.date] ? C.surface : C.ink))
    .attr("stroke", (d) => (marks[d.date] ? C.ink : C.surface))
    .attr("stroke-width", 2);
  hover(
    dots,
    (d) => `<b>${day(d.date)}</b><br>${label}: ${signed(d[key])} vs. each note's middle value across the 15 sessions${marks[d.date] ? `<br>${marks[d.date]}` : ""}`,
  );

  for (const [date, text] of Object.entries(marks)) {
    const s = sessions.find((v) => v.date === date);
    if (!s) continue;
    const cx = x(parseDay(date));
    const right = cx < w / 2;
    g.append("text")
      .attr("class", "lab ink")
      .attr("x", cx + (right ? -4 : 4))
      .attr("y", y(s[key]) + 22)
      .attr("text-anchor", right ? "start" : "end")
      .text(text);
  }
}
