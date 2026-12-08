// Session timeline: delivery, the play-log span, the 15 sessions, the excluded date and the summer gap.
import { d3, C, frame, timeAxis, hover, parseDay } from "../theme.js";
import { day } from "../format.js";

export function render(el, data) {
  const { sessions, timeline } = data.sessions;
  const { g, w, h } = frame(el, { height: 170, margin: { top: 14, right: 16, bottom: 26, left: 8 } });
  const x = d3
    .scaleTime()
    .domain([new Date("2025-09-01T00:00"), new Date("2026-12-31T00:00")])
    .range([0, w]);
  timeAxis(g, x, h, w);
  const yJam = 34;
  const yDots = h - 34;

  // play log: one tick per day with a record (the log has gaps)
  const j0 = parseDay(timeline.jamcorder[0]);
  g.append("g")
    .selectAll("line")
    .data(timeline.jamcorder_days.map(parseDay))
    .join("line")
    .attr("x1", x)
    .attr("x2", x)
    .attr("y1", yJam - 6)
    .attr("y2", yJam + 6)
    .attr("stroke", "#6f93b8")
    .attr("stroke-width", 1.5);
  g.append("text")
    .attr("class", "lab ink")
    .attr("x", x(j0) + 6)
    .attr("y", yJam - 11)
    .text(`Play log: ${timeline.jamcorder_days.length} days with records`);

  // delivery
  const dv = parseDay(timeline.delivered);
  g.append("line")
    .attr("x1", x(dv))
    .attr("x2", x(dv))
    .attr("y1", 2)
    .attr("y2", h)
    .attr("stroke", C.ink)
    .attr("stroke-dasharray", "2 4");
  g.append("text")
    .attr("class", "lab ink")
    .attr("x", x(dv) + 6)
    .attr("y", 6)
    .text("Delivered");

  // summer gap
  const [s0, s1] = timeline.summer_gap.map(parseDay);
  g.append("text")
    .attr("class", "lab")
    .attr("x", (x(s0) + x(s1)) / 2)
    .attr("y", yDots - 16)
    .attr("text-anchor", "middle")
    .text(w < 520 ? "No sessions" : "3.5 months, no sessions");
  g.append("line")
    .attr("x1", x(s0) + 10)
    .attr("x2", x(s1) - 10)
    .attr("y1", yDots)
    .attr("y2", yDots)
    .attr("stroke", C.grey)
    .attr("stroke-dasharray", "2 5");

  // sessions + the excluded one
  const pts = sessions.map((s) => ({ date: s.date, excluded: false }));
  pts.push({ date: timeline.excluded, excluded: true });
  const r = w < 520 ? 5 : 7;
  const dots = g
    .append("g")
    .selectAll("circle")
    .data(pts)
    .join("circle")
    .attr("cx", (d) => x(parseDay(d.date)))
    .attr("cy", yDots)
    .attr("r", r)
    .attr("fill", (d) => (d.excluded ? C.surface : C.steel))
    .attr("stroke", (d) => (d.excluded ? C.ink : C.surface))
    .attr("stroke-width", 2);
  hover(dots, (d) => `<b>${day(d.date)}</b><br>${d.excluded ? "Excluded: recording setup problem" : "Session"}`);

  // sessions recorded with another protocol: hollow diamonds, labelled
  const extra = data.sessions.extra || [];
  const marks = g
    .append("g")
    .selectAll("path")
    .data(extra)
    .join("path")
    .attr("d", d3.symbol().type(d3.symbolDiamond).size(w < 520 ? 110 : 160))
    .attr("transform", (d) => `translate(${x(parseDay(d.date))},${yDots})`)
    .attr("fill", C.surface)
    .attr("stroke", C.steel)
    .attr("stroke-width", 2.5);
  hover(marks, (d) => `<b>${day(d.date)}</b><br>Long protocol only: not one of the 15 sessions`);
  g.append("g")
    .selectAll("text")
    .data(extra)
    .join("text")
    .attr("class", "lab ink")
    .attr("x", (d) => x(parseDay(d.date)))
    .attr("y", yDots + 26)
    .attr("text-anchor", "middle")
    .text(w < 520 ? "Nov 17" : "Nov 17: long protocol");
}
