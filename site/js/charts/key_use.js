// How much each key had been played by each date: one bar per key above the keyboard, a slider
// and a "Step through" button to go from delivery through the sessions, and a strip of the real dates
// below with the days the play log has a file.
import { d3, C, SECTIONS, SECTION, NOTE, frame, hover, keyLayout, drawKeys, parseDay, yLabel } from "../theme.js";
import { dur, reduced } from "../motion.js";
import { sectionLegend } from "./controls.js";
import { thousands } from "../format.js";

const fmtDay = d3.timeFormat("%b %-d, %Y");
// starts on the last date, so the chart opens showing the whole record
const state = { i: null, timer: null, update: null };

function controls(fig, n) {
  let box = fig.querySelector(":scope > .spec-controls");
  if (box) return box;
  box = document.createElement("div");
  box.className = "spec-controls";
  box.innerHTML = `
    <div class="player">
      <button type="button" class="play" aria-label="Step from delivery through the sessions">Step through</button>
      <input type="range" min="0" max="${n - 1}" value="0" step="1" aria-label="Date">
      <output class="when"></output>
    </div>`;
  fig.insertBefore(box, fig.firstChild);
  box.querySelector(".play").addEventListener("click", () => (state.timer ? stop(box) : start(box, n)));
  box.querySelector("input").addEventListener("input", (e) => {
    stop(box);
    go(+e.target.value, true);
  });
  return box;
}

function go(i, animate) {
  state.i = i;
  state.update?.(animate);
}

function stop(box) {
  clearInterval(state.timer);
  state.timer = null;
  box.querySelector(".play").textContent = "Step through";
}

function start(box, n) {
  if (state.i >= n - 1) go(0, false);
  box.querySelector(".play").textContent = "Pause";
  state.timer = setInterval(
    () => {
      if (state.i >= n - 1) return stop(box);
      go(state.i + 1, true);
    },
    reduced() ? 1400 : 900,
  );
}

export function render(el, data, fig) {
  const U = data.key_use;
  const n = U.dates.length;
  const dates = U.dates.map(parseDay);
  const totals = d3.range(n).map((i) => d3.sum(U.keys, (k) => k.total[i]));
  const box = controls(fig, n);
  if (state.i === null) state.i = n - 1;
  sectionLegend(fig, el);

  const narrow = el.clientWidth < 560;
  const plotH = narrow ? 200 : 260;
  const keysH = narrow ? 36 : 52;
  const stripH = 58;
  const margin = { top: 14, right: 8, bottom: keysH + 34 + stripH, left: 54 };
  const { g, w, h } = frame(el, { height: plotH + margin.top + margin.bottom, margin });
  const L = keyLayout(w);

  // bars: linear, from 0 to the most-played key's final count
  const ymax = d3.max(U.keys, (k) => k.total[n - 1]);
  const y = d3.scaleLinear().domain([0, ymax]).nice().range([h, 0]);
  const tv = y.ticks(5);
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
        .tickFormat((v) => (v === 0 ? "0" : `${v / 1000}k`))
        .tickSize(0)
        .tickPadding(8),
    )
    .call((a) => a.select(".domain").remove());
  yLabel(g, "Notes in the play log", h, margin.left);

  const bw = Math.max(1.5, L.ww * 0.46);
  const col = g
    .append("g")
    .selectAll("g")
    .data(U.keys)
    .join("g")
    .attr("transform", (k) => `translate(${L.center(k.midi) - bw / 2},0)`);
  const bars = col
    .append("rect")
    .attr("width", bw)
    .attr("rx", Math.min(1.5, bw / 3))
    .attr("fill", (k) => SECTION[k.section].color);
  // full-height hit area, so the treble's slivers can still be hovered
  col.append("rect").attr("x", (bw - L.ww / 2) / 2).attr("width", L.ww / 2).attr("height", h).attr("fill", "transparent");
  hover(col, (k) => {
    const i = state.i;
    const when = i === 0 ? "At delivery" : `By ${fmtDay(dates[i])}`;
    return `<b>${NOTE(k.midi)}</b> (${SECTION[k.section].name})<br>${when}: ${thousands(k.total[i])} notes in the play log<br>People ${thousands(k.human[i])} · recording sessions ${thousands(k.protocol[i])}`;
  });

  // keyboard and section names
  const kb = g.append("g").attr("transform", `translate(0,${h + 8})`);
  drawKeys(kb, w, keysH);
  for (const s of SECTIONS) {
    const [x0, x1] = L.span(s.lo, s.hi);
    kb.append("text")
      .attr("class", "lab strong")
      .attr("x", (x0 + x1) / 2)
      .attr("y", keysH + 18)
      .attr("text-anchor", "middle")
      .text(s.name);
  }

  // date strip: real time, a dot per date, ticks for days with a play-log file, the summer gap
  const sy = h + 8 + keysH + 34 + 14;
  const st = g.append("g").attr("transform", `translate(0,${sy})`);
  const x = d3.scaleTime().domain([dates[0], dates[n - 1]]).range([6, w - 6]);
  const logDays = data.sessions.timeline.jamcorder_days.map(parseDay).filter((d) => d <= dates[n - 1]);
  st.append("line").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("stroke", C.rule).attr("stroke-width", 2);
  const fill = st.append("line").attr("x1", x.range()[0]).attr("stroke", C.steel).attr("stroke-width", 2);
  st.append("g")
    .selectAll("line")
    .data(logDays)
    .join("line")
    .attr("x1", x)
    .attr("x2", x)
    .attr("y1", -9)
    .attr("y2", -4)
    .attr("stroke", C.grey)
    .attr("stroke-width", 1);
  const [s0, s1] = data.sessions.timeline.summer_gap.map(parseDay);
  // dash the summer stretch, where the log is nearly empty
  st.append("line")
    .attr("x1", x(s0))
    .attr("x2", x(s1))
    .attr("stroke", C.surface)
    .attr("stroke-width", 3)
    .attr("stroke-dasharray", "4 4");
  st.append("text")
    .attr("class", "lab")
    .attr("x", (x(s0) + x(s1)) / 2)
    .attr("y", -13)
    .attr("text-anchor", "middle")
    .text(narrow ? "1 log day" : "Summer: 1 day in the play log");
  const dots = st
    .append("g")
    .selectAll("circle")
    .data(dates)
    .join("circle")
    .attr("cx", x)
    .attr("r", 4)
    .attr("stroke", C.surface)
    .attr("stroke-width", 1.5)
    .style("cursor", "pointer")
    .on("click", (e, d) => {
      stop(box);
      go(dates.indexOf(d), true);
    });
  const fmtTick = (d) => (d.getMonth() === 0 ? d3.timeFormat("%b %Y")(d) : d3.timeFormat("%b")(d));
  st.append("g")
    .attr("class", "axis")
    .attr("transform", "translate(0,10)")
    .call(
      d3
        .axisBottom(x)
        .ticks(d3.timeMonth.every(narrow ? 3 : 2))
        .tickFormat(fmtTick)
        .tickSize(0)
        .tickPadding(6),
    )
    .call((a) => a.select(".domain").remove());
  st.append("text")
    .attr("class", "lab")
    .attr("x", x.range()[0])
    .attr("y", -13)
    .text("Delivery");

  const slider = box.querySelector("input");
  const when = box.querySelector(".when");
  state.update = (animate) => {
    const i = state.i;
    slider.value = i;
    const label = i === 0 ? "delivery" : `session ${i} of ${n - 1}`;
    when.textContent = `${fmtDay(dates[i])}, ${label}: ${thousands(totals[i])} notes`;
    const t = animate ? dur(600) : 0;
    bars
      .transition()
      .duration(t)
      .ease(d3.easeCubicOut)
      .attr("y", (k) => y(k.total[i]))
      .attr("height", (k) => h - y(k.total[i]));
    fill.transition().duration(t).attr("x2", x(dates[i]));
    dots.attr("fill", (d, j) => (j <= i ? C.steel : C.grey)).attr("r", (d, j) => (j === i ? 6 : 4));
  };
  state.update(false);
}
