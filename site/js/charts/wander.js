// Single notes across sessions vs. the same note struck six times on one day.
// One small panel per note: ring time at each session (dots), the six June 8 strikes (rings),
// and the whole-piano fitted trend for scale. Each note vs. its middle value across the sessions.
import { d3, C, hover, parseDay } from "../theme.js";
import { signed, day } from "../format.js";

const NOTE_NAME = { "C#4": "C♯4", F5: "F5", A6: "A6" };

export function render(el, data, fig) {
  if (!fig.querySelector(":scope > .legend")) {
    const ul = document.createElement("ul");
    ul.className = "legend";
    ul.innerHTML = `
      <li><span class="sw" style="background:${C.steel}"></span>One session</li>
      <li><span class="sw" style="background:#fff;border:2px solid ${C.ink};box-sizing:border-box"></span>Same note, six strikes on June 8</li>
      <li><span class="sw bar" style="background:none;border-top:2px dashed ${C.grey};height:0"></span>Average trend, all notes (main ring-time measure)</li>`;
    el.before(ul);
  }
  d3.select(el).selectAll("*").remove();
  const W = Math.max(280, el.clientWidth);
  const notes = data.wander_notes.notes;
  // one row per note, sharing the date axis; fit the rows to the space the chart has
  const legendH = (fig.querySelector(":scope > .legend")?.offsetHeight || 0) + 12;
  const avail = (fig.clientHeight || 560) - legendH;
  const axisH = 24;
  const gap = 6;
  const ph = Math.max(96, Math.min(170, (avail - axisH) / notes.length - gap));
  const pw = W;
  const svg = d3
    .select(el)
    .append("svg")
    .attr("width", W)
    .attr("height", notes.length * (ph + gap) + axisH)
    .attr("role", "img")
    .attr("aria-label", fig.getAttribute("aria-label") || "");
  const m = { top: 20, right: 14, bottom: 4, left: 66 };
  const trend = data.sessions.fits.decay.map(([d, v]) => [parseDay(d), v]);
  // one vertical label for all three rows
  const totalH = notes.length * (ph + gap);
  svg
    .append("text")
    .attr("class", "lab ink y-label")
    .attr("transform", `translate(13,${totalH / 2 + 10}) rotate(-90)`)
    .attr("text-anchor", "middle")
    .text(W < 520 ? "Ring time vs. middle (%)" : "Ring time vs. its middle value (%)");
  const clusters = [];

  notes.forEach((n, i) => {
    const g = svg
      .append("g")
      .attr("transform", `translate(${m.left},${i * (ph + gap) + m.top})`);
    const w = pw - m.left - m.right;
    const h = ph - m.top - m.bottom;
    const x = d3
      .scaleTime()
      .domain([new Date("2025-11-01T00:00"), new Date("2026-10-12T00:00")])
      .range([0, w]);
    const vals = n.sessions.map((s) => s.value).concat(n.same_day);
    const lo = Math.min(-10, d3.min(vals));
    const hi = Math.max(10, d3.max(vals));
    const y = d3
      .scaleLinear()
      .domain([lo - (hi - lo) * 0.08, hi + (hi - lo) * 0.08])
      .nice(3)
      .range([h, 0]);

    g.append("text").attr("class", "lab strong").attr("x", 0).attr("y", -6).style("font-size", "15px").text(NOTE_NAME[n.note]);
    const tv = y.ticks(3);
    g.append("g").attr("class", "grid").selectAll("line").data(tv).join("line").attr("x2", w).attr("y1", y).attr("y2", y);
    g.append("g")
      .attr("class", "axis")
      .call(
        d3
          .axisLeft(y)
          .tickValues(tv)
          .tickFormat((v) => (v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`))
          .tickSize(0)
          .tickPadding(6),
      )
      .call((a) => a.select(".domain").remove());
    g.append("line").attr("class", "zero").attr("x2", w).attr("y1", y(0)).attr("y2", y(0));
    const last = i === notes.length - 1;
    g.append("g")
      .attr("class", "axis")
      .attr("transform", `translate(0,${h})`)
      .attr("opacity", last ? 1 : 0)
      .call(
        d3
          .axisBottom(x)
          .tickValues(x.ticks(d3.timeMonth.every(2)))
          .tickFormat((d) => (d.getMonth() === 0 ? d3.timeFormat("%b %Y")(d) : d3.timeFormat("%b")(d)))
          .tickSize(4)
          .tickSizeOuter(0),
      );

    // average trend (whole piano), for scale
    g.append("path")
      .attr(
        "d",
        d3
          .line()
          .x((d) => x(d[0]))
          .y((d) => y(d[1]))(trend),
      )
      .attr("fill", "none")
      .attr("stroke", C.grey)
      .attr("stroke-width", 2)
      .attr("stroke-dasharray", "5 4");

    // sessions
    const sd = g
      .append("g")
      .selectAll("circle")
      .data(n.sessions.filter((s) => s.date !== n.same_day_date)) // June 8 is in the six-strike cluster
      .join("circle")
      .attr("cx", (s) => x(parseDay(s.date)))
      .attr("cy", (s) => y(s.value))
      .attr("r", 5)
      .attr("fill", C.steel)
      .attr("stroke", C.surface)
      .attr("stroke-width", 1.5);
    hover(sd, (s) => `<b>${NOTE_NAME[n.note]}, ${day(s.date)}</b><br>Ring time ${signed(s.value)} vs. its middle value across the sessions`);

    // the six same-day strikes, spread sideways so each ring is visible
    const cx = x(parseDay(n.same_day_date));
    const rd = g
      .append("g")
      .selectAll("circle")
      .data(n.same_day)
      .join("circle")
      .attr("cx", (v, j) => cx + ((j % 3) - 1) * 7)
      .attr("cy", (v) => y(v))
      .attr("r", 4.5)
      .attr("fill", C.surface)
      .attr("stroke", C.ink)
      .attr("stroke-width", 1.75);
    hover(rd, (v) => `<b>${NOTE_NAME[n.note]}, June 8</b><br>One of six strikes that day: ${signed(v)}`);
    const sameLo = d3.min(n.same_day);
    const sameHi = d3.max(n.same_day);
    clusters.push({ g, x0: cx - 12, x1: cx + 12, y0: y(sameHi), y1: y(sameLo) });

    // spread across sessions, as a bracket at the right edge
    const sLo = d3.min(n.sessions, (s) => s.value);
    const sHi = d3.max(n.sessions, (s) => s.value);
    g.append("path")
      .attr("d", `M${w + 2},${y(sHi)} H${w + 7} V${y(sLo)} H${w + 2}`)
      .attr("fill", "none")
      .attr("stroke", C.steel)
      .attr("stroke-width", 1.5);
    g.append("text")
      .attr("class", "lab")
      .attr("x", w)
      .attr("y", -6)
      .attr("text-anchor", "end")
      .text(
        w < 420
          ? `Range: sessions ${Math.round(sHi - sLo)} points, same day ${(sameHi - sameLo).toFixed(1)}`
          : `Range across sessions: ${Math.round(sHi - sLo)} points. Same day: ${(sameHi - sameLo).toFixed(1)}`,
      );
  });

  const api = { svg, clusters };
  el._api = api;
  el.dispatchEvent(new CustomEvent("redrawn"));
  return api;
}
