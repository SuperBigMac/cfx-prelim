// Room humidity every 12 hours, with gaps, and the period after the latest sensor export.
import { d3, C, frame, timeAxis, showTip, hideTip, parseDay, yLabel } from "../theme.js";
import { day } from "../format.js";

export function render(el, data) {
  const start = new Date("2025-11-01T00:00");
  const end = new Date("2026-12-01T00:00");
  const pts = data.humidity.readings.map(([t, v]) => ({ t: new Date(t), v })).filter((p) => p.t >= start);
  const { g, w, h } = frame(el, { height: 250, margin: { top: 14, right: 16, bottom: 46, left: 62 } });
  const x = d3.scaleTime().domain([start, end]).range([0, w]);
  const y = d3.scaleLinear().domain([20, 70]).range([h, 0]);
  const last = parseDay(data.humidity.last_reading);

  // shade the stretch after the latest export; label it only when there is room for the words
  const band = w - x(last) >= 90;
  g.append("rect").attr("x", x(last)).attr("y", 0).attr("width", w - x(last)).attr("height", h).attr("fill", C.faint);
  if (band) {
    g.append("text")
      .attr("class", "lab ink")
      .attr("x", (x(last) + w) / 2)
      .attr("y", y(52))
      .attr("text-anchor", "middle")
      .text("Not yet");
    g.append("text")
      .attr("class", "lab ink")
      .attr("x", (x(last) + w) / 2)
      .attr("y", y(52) + 17)
      .attr("text-anchor", "middle")
      .text("downloaded");
  }

  const tv = [20, 40, 60];
  g.append("g").attr("class", "grid").selectAll("line").data(tv).join("line").attr("x2", x(last)).attr("y1", y).attr("y2", y);
  g.append("g")
    .attr("class", "axis")
    .call(
      d3
        .axisLeft(y)
        .tickValues(tv)
        .tickFormat((v) => `${v}%`)
        .tickSize(0)
        .tickPadding(8),
    )
    .call((a) => a.select(".domain").remove());
  timeAxis(g, x, h, w);
  yLabel(g, "Relative humidity (%)", h, 62);

  // break the line where readings are missing for more than two days
  const segs = [];
  let cur = [];
  for (const p of pts) {
    if (cur.length && p.t - cur[cur.length - 1].t > 2 * 864e5) {
      segs.push(cur);
      cur = [];
    }
    cur.push(p);
  }
  if (cur.length) segs.push(cur);
  const line = d3
    .line()
    .x((d) => x(d.t))
    .y((d) => y(d.v));
  g.append("g")
    .selectAll("path")
    .data(segs.filter((s) => s.length > 1))
    .join("path")
    .attr("d", line)
    .attr("fill", "none")
    .attr("stroke", C.steel)
    .attr("stroke-width", 1.75);

  // sessions along the bottom
  const sy = h + 34;
  g.append("text").attr("class", "lab").attr("x", -8).attr("y", sy + 4).attr("text-anchor", "end").text("Sessions");
  g.append("g")
    .selectAll("circle")
    .data(data.sessions.sessions)
    .join("circle")
    .attr("cx", (d) => x(parseDay(d.date)))
    .attr("cy", sy)
    .attr("r", 3.5)
    .attr("fill", C.ink);

  // crosshair tooltip on the nearest reading
  const rule = g.append("line").attr("y1", 0).attr("y2", h).attr("stroke", C.ink).attr("stroke-width", 1).attr("opacity", 0);
  const bis = d3.bisector((d) => d.t).center;
  g.append("rect")
    .attr("width", w)
    .attr("height", h)
    .attr("fill", "transparent")
    .on("pointermove", (e) => {
      const [mx] = d3.pointer(e);
      const t = x.invert(mx);
      if (t > last) {
        rule.attr("opacity", 0);
        showTip(e, `No readings downloaded after ${day(data.humidity.last_reading)}`);
        return;
      }
      const p = pts[bis(pts, t)];
      const far = Math.abs(p.t - t) > 2 * 864e5;
      rule.attr("x1", x(p.t)).attr("x2", x(p.t)).attr("opacity", far ? 0 : 0.5);
      showTip(e, far ? `<b>${day(t.toISOString())}</b><br>No reading` : `<b>${day(p.t.toISOString())}</b><br>Humidity ${p.v}%`);
    })
    .on("pointerleave", () => {
      rule.attr("opacity", 0);
      hideTip();
    });
  const api = { g, x, y, w, h, last, pts, band };
  el._api = api;
  el.dispatchEvent(new CustomEvent("redrawn"));
  return api;
}
