// "What has changed": one chart that morphs as the reader scrolls.
// Steps: decay-dots -> decay-fit -> bright -> bright-ends -> sections -> sections-ring.
import { d3, C, SECTION, SECTIONS, NOTE, keyLayout, drawKeys, hover, showTip, hideTip, parseDay } from "../theme.js";
const ML = 66;
import { dur, reduced } from "../motion.js";
import { pm, signed, day, thousands } from "../format.js";
import { overlay, ring, bracket, box } from "../highlight.js";

const STATES = {
  "decay-dots": { mode: "time", metric: "decay", fit: false, ends: false },
  "decay-fit": { mode: "time", metric: "decay", fit: true, ends: false },
  bright: { mode: "time", metric: "bright", fit: true, ends: false },
  "bright-ends": { mode: "time", metric: "bright", fit: true, ends: true },
  "bright-map": { mode: "map" },
  sections: { mode: "keys", feature: "sc_rel" },
  "sections-ring": { mode: "keys", feature: "fixed_hl1" },
};
const DOMAIN = { decay: [-4, 4], bright: [-2, 3], sc_rel: [-6, 16], fixed_hl1: [-50, 70] };
// sessions recorded with another protocol: drawn as hollow diamonds, outside the fitted trend
const EXTRA_LABEL = { long_protocol: ["Nov 17", "long protocol"] };
const EXTRA_NOTE = "Long protocol only: the first 3 s of each held note stand in for the usual short notes. Not part of the fitted trend.";
const TITLES = {
  "decay-dots": "Ring time at each session, vs. each note's middle value across the 15 sessions",
  "decay-fit": "Ring time at each session, vs. each note's middle value across the 15 sessions, with the fitted trend",
  bright: "Brightness at each session, vs. each note's middle value across the 15 sessions, with the fitted trend",
  "bright-ends": "Brightness vs. each note's middle value across the 15 sessions: the first session and the one after summer",
  "bright-map": "Brightness of each key at each session, vs. that key's middle value across the 15 sessions",
  sections: "Brightness change per key and string section, Nov 17 to Jun 8 (fitted)",
  "sections-ring": "Ring time change per key and string section, Nov 17 to Sep 25 (fitted)",
};
const DULL = "#1f5f99";
const BRIGHT = "#a0720a";
const MID = "#f2f2ef";
const CLAMP = 6;
const shortDate = (s) => d3.timeFormat("%b %-d")(parseDay(s));
const ENDS = { "2025-11-17": "First session", "2026-09-25": "After summer" };
const fmtPct = (v) => (v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`);

let S = null; // the drawn scene

export function title(step) {
  return TITLES[step];
}

export function render(el, data, { width, height }) {
  d3.select(el).selectAll("*").remove();
  const narrow = width < 520;
  const m = { top: 30, right: 12, bottom: 30, left: ML };
  const keysH = narrow ? 34 : 48;
  const w = width - m.left - m.right;
  const hTime = height - m.top - m.bottom;
  const hKeys = height - m.top - (keysH + 56);
  const svg = d3.select(el).append("svg").attr("width", width).attr("height", height).attr("role", "img");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  const L = keyLayout(w);
  const x = d3
    .scaleTime()
    .domain([new Date("2025-11-01T00:00"), new Date("2026-12-20T00:00")])
    .range([0, w]);
  const y = d3.scaleLinear().domain(DOMAIN.decay).range([hTime, 0]);

  // hatch for the wound bass
  const pid = "hatch-story";
  g.append("defs")
    .append("pattern")
    .attr("id", pid)
    .attr("patternUnits", "userSpaceOnUse")
    .attr("width", 7)
    .attr("height", 7)
    .attr("patternTransform", "rotate(45)")
    .append("line")
    .attr("y2", 7)
    .attr("stroke", SECTION.bass.color)
    .attr("stroke-opacity", 0.22)
    .attr("stroke-width", 2);
  const [b0, b1] = L.span(SECTION.bass.lo, SECTION.bass.hi);
  const wound = g.append("g").attr("opacity", 0);
  wound.append("rect").attr("x", b0).attr("width", b1 - b0).attr("y", 0).attr("height", hKeys).attr("fill", `url(#${pid})`);
  wound.append("text").attr("class", "lab ink").attr("x", b0 + 4).attr("y", 14).text("Wound strings");

  const gridG = g.append("g").attr("class", "axis grid-axis");
  const zero = g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", w);
  const timeG = g.append("g").attr("class", "axis").attr("transform", `translate(0,${hTime})`);
  const ticks = x.ticks(d3.timeMonth.every(narrow ? 3 : 2));
  timeG.call(
    d3
      .axisBottom(x)
      .tickValues(ticks)
      .tickFormat((d) => (d.getMonth() === 0 ? d3.timeFormat("%b %Y")(d) : d3.timeFormat("%b")(d)))
      .tickSizeOuter(0)
      .tickSize(5),
  );

  // section bands (keys mode)
  const bands = g
    .append("g")
    .selectAll("g")
    .data(SECTIONS)
    .join("g")
    .attr("opacity", 0);
  bands.each(function (s) {
    const [x0, x1] = L.span(s.lo, s.hi);
    const sel = d3.select(this);
    sel.append("rect").attr("class", "band").attr("x", x0 + 1).attr("width", x1 - x0 - 2).attr("rx", 3).attr("fill", s.color).attr("fill-opacity", 0.16);
    sel.append("line").attr("class", "est").attr("x1", x0 + 1).attr("x2", x1 - 1).attr("stroke", s.color).attr("stroke-width", 3).attr("stroke-linecap", "round");
  });

  // fitted curves (time mode), split at the start of the summer gap
  const gap = parseDay(data.sessions.timeline.summer_gap[0]);
  const fitPts = (key) => data.sessions.fits[key].map(([d, v]) => [parseDay(d), v]);
  const split = fitPts("decay").findIndex((p) => p[0] >= gap);
  const fitA = g.append("path").attr("fill", "none").attr("stroke", C.steel).attr("stroke-width", 2.5);
  const fitB = g.append("path").attr("fill", "none").attr("stroke", C.steel).attr("stroke-width", 2.5).attr("stroke-dasharray", "2 6").attr("stroke-linecap", "round");

  // session dots and end labels
  const sessions = data.sessions.sessions;
  const dots = g
    .append("g")
    .selectAll("circle")
    .data(sessions, (d) => d.date)
    .join("circle")
    .attr("cx", (d) => x(parseDay(d.date)))
    .attr("r", 0)
    .attr("stroke-width", 2);
  const endLabels = g
    .append("g")
    .selectAll("text")
    .data(sessions.filter((s) => ENDS[s.date]))
    .join("text")
    .attr("class", "lab ink")
    .attr("opacity", 0)
    .attr("text-anchor", (d) => (x(parseDay(d.date)) < w / 2 ? "start" : "end"))
    .attr("x", (d) => x(parseDay(d.date)) + (x(parseDay(d.date)) < w / 2 ? -4 : 4))
    .text((d) => ENDS[d.date]);

  // extra points (another protocol): hollow diamonds with a direct label
  const extraData = data.sessions.extra || [];
  const diamond = d3.symbol().type(d3.symbolDiamond).size(narrow ? 90 : 130);
  const extra = g
    .append("g")
    .selectAll("path")
    .data(extraData, (d) => d.date)
    .join("path")
    .attr("d", diamond)
    .attr("fill", C.surface)
    .attr("stroke", C.steel)
    .attr("stroke-width", 2.5)
    .attr("opacity", 0);
  const extraLabels = g
    .append("g")
    .selectAll("text")
    .data(extraData, (d) => d.date)
    .join("text")
    .attr("class", "lab ink")
    .attr("text-anchor", "middle")
    .attr("opacity", 0);
  // two short centred lines, so the label clears the highlight bracket at the last session
  extraLabels
    .selectAll("tspan")
    .data((d) => (narrow ? EXTRA_LABEL[d.kind].slice(0, 1) : EXTRA_LABEL[d.kind]))
    .join("tspan")
    .attr("dy", (d, i) => (i ? 13 : 0))
    .text((d) => d);

  // keyboard (keys mode), parked below the chart until needed
  const kb = g.append("g").attr("opacity", 0).attr("transform", `translate(0,${height})`);
  drawKeys(kb, w, keysH);
  for (const s of SECTIONS) {
    const [x0, x1] = L.span(s.lo, s.hi);
    kb.append("text").attr("class", "lab strong").attr("x", (x0 + x1) / 2).attr("y", keysH + 21).attr("text-anchor", "middle").style("font-size", narrow ? "11px" : null).text(s.name);
    // the range itself, as a coloured strip under its keys
    kb.append("rect").attr("x", x0 + 1).attr("width", x1 - x0 - 2).attr("y", keysH + 3).attr("height", 5).attr("rx", 2).attr("fill", s.color);
    if (!narrow) {
      kb.append("text").attr("class", "lab").attr("x", (x0 + x1) / 2).attr("y", keysH + 35).attr("text-anchor", "middle").text(`${NOTE(s.lo)}–${NOTE(s.hi)}`);
    }
  }
  const keyG = g.append("g");
  // vertical y-axis label: the quantity and unit (the pinned title carries the full sentence)
  const yNote = g.append("text").attr("class", "lab ink y-label").attr("text-anchor", "middle");

  // brightness map: one row per session (top = first), one column per key
  const ps = data.perkey_sessions;
  const centers = ps.keys.map((k) => L.center(k));
  const edges = centers.map((c, i) => [
    i ? (centers[i - 1] + c) / 2 : c - L.ww / 2,
    i < centers.length - 1 ? (c + centers[i + 1]) / 2 : c + L.ww / 2,
  ]);
  const nRows = ps.dates.length;
  const gapExtra = Math.round(hKeys * 0.1);
  const rowH = (hKeys - gapExtra) / nRows;
  const rowY = (i) => i * rowH + (i === nRows - 1 ? gapExtra : 0);
  const color = d3.scaleLinear().domain([-CLAMP, 0, CLAMP]).range([DULL, MID, BRIGHT]).clamp(true);
  const mapG = g.append("g").attr("opacity", 0).style("pointer-events", "none");
  const mapRows = mapG
    .selectAll("g.row")
    .data(d3.range(nRows))
    .join("g")
    .attr("class", "row")
    .attr("transform", (i) => `translate(0,${rowY(i)})`);
  mapRows
    .selectAll("rect")
    .data((i) => ps.keys.map((k, ki) => ({ k, ki, di: i, v: ps.values[ki][i] })).filter((c) => c.v !== null))
    .join("rect")
    .attr("x", (c) => edges[c.ki][0])
    .attr("width", (c) => Math.max(0.5, edges[c.ki][1] - edges[c.ki][0] - 0.6))
    .attr("height", Math.max(1, rowH - 1.5))
    .attr("fill", (c) => color(c.v))
    .on("pointerenter pointermove", (e, c) =>
      showTip(e, `<b>${NOTE(c.k)}</b>, ${shortDate(ps.dates[c.di])}<br>Brightness ${signed(c.v)} vs. this key's middle value across the 15 sessions`),
    )
    .on("pointerleave", hideTip);
  mapG
    .selectAll("text.rowlab")
    .data(d3.range(nRows))
    .join("text")
    .attr("class", "lab")
    .attr("x", -6)
    .attr("y", (i) => rowY(i) + rowH / 2 + 4)
    .attr("text-anchor", "end")
    .style("font-size", "11px")
    .text((i) => (narrow && i % 2 && i !== nRows - 1 ? "" : shortDate(ps.dates[i])));
  // where one pitch range ends and the next begins, continued up from the keyboard
  mapG
    .selectAll("line.range")
    .data(SECTIONS.slice(1))
    .join("line")
    .attr("class", "range")
    .attr("x1", (s) => L.span(s.lo, s.hi)[0])
    .attr("x2", (s) => L.span(s.lo, s.hi)[0])
    .attr("y1", 0)
    .attr("y2", hKeys + 8)
    .attr("stroke", C.ink)
    .attr("stroke-width", 1.25);
  mapG
    .append("text")
    .attr("class", "lab")
    .attr("x", w)
    .attr("y", rowY(nRows - 1) - gapExtra / 2 + 2)
    .attr("text-anchor", "end")
    .attr("stroke", C.surface)
    .attr("stroke-width", 4)
    .style("paint-order", "stroke")
    .text("Summer: no sessions");
  const gid = "map-gradient";
  const grad = svg.append("defs").append("linearGradient").attr("id", gid);
  grad.append("stop").attr("offset", "0%").attr("stop-color", DULL);
  grad.append("stop").attr("offset", "50%").attr("stop-color", MID);
  grad.append("stop").attr("offset", "100%").attr("stop-color", BRIGHT);
  const lw = Math.min(120, w * 0.25);
  const leg = mapG.append("g").attr("transform", `translate(${w - lw - 58},-20)`);
  leg.append("rect").attr("width", lw).attr("height", 8).attr("rx", 2).attr("fill", `url(#${gid})`);
  leg.append("text").attr("class", "lab").attr("x", -6).attr("y", 8).attr("text-anchor", "end").text(narrow ? "Duller" : "vs. each key's middle value: duller");
  leg.append("text").attr("class", "lab").attr("x", lw + 6).attr("y", 8).text("Brighter");

  S = { data, svg, g, w, hTime, hKeys, keysH, x, y, L, gridG, zero, timeG, bands, fitA, fitB, split, fitPts, dots, endLabels, extra, extraLabels, kb, keyG, wound, mapG, mapRows, yNote, map: { rowY, rowH, edges, keys: ps.keys }, narrow, step: null, intro: S?.intro || reduced() };
  hover(dots, (d) => {
    const metric = S.metric || "decay";
    const label = metric === "decay" ? "Ring time" : "Brightness";
    return `<b>${day(d.date)}</b><br>${label}: ${signed(d[metric])} vs. each note's middle value across the 15 sessions${ENDS[d.date] && S.ends ? `<br>${ENDS[d.date]}` : ""}`;
  });
  hover(extra, (d) => {
    const metric = S.metric || "decay";
    const label = metric === "decay" ? "Ring time" : "Brightness";
    return `<b>${day(d.date)}</b><br>${label}: ${signed(d[metric])} vs. each note's middle value across the 15 sessions<br>${EXTRA_NOTE}`;
  });
}

function axisY(t, domain, h, animate) {
  S.y.domain(domain).range([h, 0]);
  const ax = d3
    .axisLeft(S.y)
    .ticks(6)
    .tickFormat(fmtPct)
    .tickSize(-S.w)
    .tickPadding(8);
  (animate ? S.gridG.transition(t) : S.gridG).call(ax).call((a) => a.select(".domain").remove());
  S.gridG.selectAll(".tick line").attr("stroke", C.faint);
  const zs = animate ? S.zero.transition(t) : S.zero;
  zs.attr("y1", S.y(0)).attr("y2", S.y(0));
}

function hideExtra(go) {
  go(S.extra).attr("opacity", 0);
  S.extra.style("pointer-events", "none");
  go(S.extraLabels).attr("opacity", 0);
}

export function update(step, { animate }) {
  if (!S) return;
  const st = STATES[step];
  const prev = S.step ? STATES[S.step] : null;
  S.step = step;
  const t = d3.transition().duration(animate ? dur(900) : 0).ease(d3.easeCubicInOut);
  const go = (sel) => (animate ? sel.transition(t) : sel);
  const live = S.intro; // before the intro plays, marks stay hidden

  if (st.mode === "map") {
    go(S.gridG).attr("opacity", 0);
    go(S.zero).attr("opacity", 0);
    go(S.timeG).attr("opacity", 0);
    go(S.dots).attr("opacity", 0).attr("r", 0);
    S.dots.style("pointer-events", "none");
    go(S.endLabels).attr("opacity", 0);
    hideExtra(go);
    go(S.fitA).attr("opacity", 0);
    go(S.fitB).attr("opacity", 0);
    go(S.bands).attr("opacity", 0);
    go(S.keyG.selectAll("circle")).attr("opacity", 0).attr("r", 0);
    go(S.wound).attr("opacity", 0);
    go(S.kb).attr("opacity", 1).attr("transform", `translate(0,${S.hKeys + 8})`);
    S.mapG.style("pointer-events", null).attr("opacity", 1);
    S.yNote.text("Session").attr("transform", `translate(${-ML + 13},${S.hKeys / 2}) rotate(-90)`);
    if (animate && !reduced()) {
      S.mapRows.interrupt().attr("opacity", 0).transition().delay((i) => 250 + i * 55).duration(350).attr("opacity", 1);
    } else {
      S.mapRows.interrupt().attr("opacity", 1);
    }
    return;
  }
  go(S.mapG).attr("opacity", 0);
  S.mapG.style("pointer-events", "none");
  go(S.gridG).attr("opacity", 1);
  go(S.zero).attr("opacity", 1);

  if (st.mode === "time") {
    const what = st.metric === "decay" ? "Ring time" : "Brightness";
    S.yNote
      .text(S.narrow ? `${what} vs. middle (%)` : `${what} vs. its middle value (%)`)
      .attr("transform", `translate(${-ML + 13},${S.hTime / 2}) rotate(-90)`);
    S.metric = st.metric;
    S.ends = st.ends;
    axisY(t, DOMAIN[st.metric], S.hTime, animate);
    go(S.timeG).attr("opacity", 1);
    go(S.kb).attr("opacity", 0).attr("transform", `translate(0,${S.hTime + 200})`);
    go(S.wound).attr("opacity", 0);
    go(S.bands).attr("opacity", 0);
    go(S.keyG.selectAll("circle")).attr("opacity", 0).attr("r", 0);

    const r = S.narrow ? 4.5 : 6;
    S.dots.style("pointer-events", null);
    go(S.dots)
      .attr("cy", (d) => S.y(d[st.metric]))
      .attr("r", live ? r : 0)
      .attr("opacity", (d) => (st.ends && !ENDS[d.date] ? 0.3 : 1))
      .attr("fill", (d) => (st.ends && ENDS[d.date] ? C.surface : C.ink))
      .attr("stroke", (d) => (st.ends && ENDS[d.date] ? C.ink : C.surface));
    go(S.endLabels)
      .attr("y", (d) => S.y(d[st.metric]) + 22)
      .attr("opacity", st.ends ? 1 : 0);
    S.extra.style("pointer-events", null);
    go(S.extra)
      .attr("transform", (d) => `translate(${S.x(parseDay(d.date))},${S.y(d[st.metric])})`)
      .attr("opacity", live ? (st.ends ? 0.3 : 1) : 0);
    const lines = S.narrow ? 1 : 2;
    S.extraLabels.selectAll("tspan").attr("x", (d, i, n) => S.x(parseDay(d3.select(n[i].parentNode).datum().date)));
    go(S.extraLabels)
      .attr("y", (d) => S.y(d[st.metric]) + (st.metric === "decay" ? 26 : -16 - 13 * (lines - 1)))
      .attr("opacity", live && !st.ends ? 1 : 0);

    const line = d3
      .line()
      .x((d) => S.x(d[0]))
      .y((d) => S.y(d[1]));
    const pts = S.fitPts(st.metric);
    const a = pts.slice(0, S.split);
    const b = pts.slice(S.split - 1);
    const firstFit = st.fit && (!prev || !prev.fit || prev.mode !== "time");
    if (firstFit && animate && !reduced()) {
      S.fitA.interrupt().attr("d", line(a)).attr("opacity", 1);
      const n = S.fitA.node().getTotalLength();
      S.fitA.attr("stroke-dasharray", `${n} ${n}`).attr("stroke-dashoffset", n).transition().duration(1100).ease(d3.easeCubicInOut).attr("stroke-dashoffset", 0).on("end", function () {
        d3.select(this).attr("stroke-dasharray", null);
      });
      // the summer segment is drawn only for ring time (a straight line); one post-summer session
      // can't show a curve's shape, so brightness stops at June 8
      S.fitB.interrupt().attr("d", line(b)).attr("opacity", 0).transition().delay(1000).duration(500).attr("opacity", st.metric === "decay" ? 1 : 0);
    } else {
      S.fitA.attr("stroke-dasharray", null).attr("stroke-dashoffset", null);
      go(S.fitA).attr("d", line(a)).attr("opacity", st.fit && live ? 1 : 0);
      go(S.fitB).attr("d", line(b)).attr("opacity", st.fit && live && st.metric === "decay" ? 1 : 0);
    }
    return;
  }

  // keys mode
  S.yNote
    .text(st.feature === "sc_rel" ? "Change in brightness (%)" : "Change in ring time (%)")
    .attr("transform", `translate(${-ML + 13},${S.hKeys / 2}) rotate(-90)`);
  const feat = st.feature;
  const estimand = feat === "fixed_hl1" ? "D1" : "B1";
  axisY(t, DOMAIN[feat], S.hKeys, animate);
  go(S.timeG).attr("opacity", 0);
  go(S.dots).attr("opacity", 0).attr("r", 0);
  S.dots.style("pointer-events", "none");
  go(S.endLabels).attr("opacity", 0);
  hideExtra(go);
  go(S.fitA).attr("opacity", 0);
  go(S.fitB).attr("opacity", 0);
  go(S.kb).attr("opacity", 1).attr("transform", `translate(0,${S.hKeys + 8})`);
  go(S.wound).attr("opacity", 1);

  const secs = new Map(
    S.data.sections.filter((s) => s.feature === feat && s.estimand === estimand && s.date_set === "full").map((s) => [s.section, s]),
  );
  const [d0, d1] = DOMAIN[feat];
  const clamp = (v) => Math.max(d0, Math.min(d1, v));
  const enteringKeys = !prev || prev.mode !== "keys";
  if (enteringKeys) {
    // bands start flat on zero, then grow to their interval
    S.bands.selectAll(".band").attr("y", S.y(0)).attr("height", 0);
    S.bands.selectAll(".est").attr("y1", S.y(0)).attr("y2", S.y(0));
  }
  go(S.bands).attr("opacity", 1);
  const bt = animate ? d3.transition(t).delay(enteringKeys ? dur(350) : 0) : null;
  const gob = (sel) => (animate ? sel.transition(bt) : sel);
  gob(S.bands.select(".band"))
    .attr("y", (s) => S.y(clamp(secs.get(s.key).ci_hi)))
    .attr("height", (s) => Math.max(1, S.y(clamp(secs.get(s.key).ci_lo)) - S.y(clamp(secs.get(s.key).ci_hi))));
  gob(S.bands.select(".est"))
    .attr("y1", (s) => S.y(secs.get(s.key).value))
    .attr("y2", (s) => S.y(secs.get(s.key).value));
  hover(S.bands, (s) => {
    const e = secs.get(s.key);
    return `<b>${s.name}</b> ${NOTE(s.lo)}–${NOTE(s.hi)}${s.wound ? ", wound strings" : ""}<br>${feat === "sc_rel" ? "Brightness change, Nov 17 to Jun 8 (fitted)" : "Ring time change, Nov 17 to Sep 25 (fitted)"}: ${pm(e)}`;
  });

  const keys = S.data.perkey.filter((k) => k.feature === feat);
  const r = S.narrow ? 2.6 : 3.4;
  const kd = S.keyG
    .selectAll("circle")
    .data(keys, (k) => k.midi)
    .join(
      (enter) =>
        enter
          .append("circle")
          .attr("cx", (k) => S.L.center(k.midi))
          .attr("cy", S.y(0))
          .attr("r", 0)
          .attr("opacity", 0),
      (upd) => upd,
      (exit) => (animate ? exit.transition(t).attr("r", 0).attr("opacity", 0).remove() : exit.remove()),
    )
    .attr("fill", (k) => SECTION[k.section].color)
    .attr("stroke", (k) => (k.value < d0 || k.value > d1 ? C.ink : C.surface))
    .attr("stroke-width", (k) => (k.value < d0 || k.value > d1 ? 1.2 : 0.6));
  const kt = animate ? kd.transition(t).delay((k) => (enteringKeys ? dur(500 + (k.midi - 21) * 9) : 0)) : kd;
  kt.attr("cy", (k) => S.y(clamp(k.value)))
    .attr("r", r)
    .attr("opacity", 0.6);
  hover(
    kd,
    (k) =>
      `<b>${NOTE(k.midi)}</b> (${SECTION[k.section].name})<br>${feat === "sc_rel" ? "Brightness change, Nov 17 to Jun 8" : "Ring time change, Nov 17 to Sep 25"}: ${signed(k.value)}, 95% CI ${signed(k.ci_lo)} to ${signed(k.ci_hi)}${k.value < d0 || k.value > d1 ? "<br>(off the scale)" : ""}<br>${thousands(k.plays)} notes in the play log`,
  );
}

// First time the chart comes into view: dots grow in left to right.
export function intro(step) {
  if (!S || S.intro) return;
  S.intro = true;
  const st = STATES[step];
  if (st.mode !== "time") {
    update(step, { animate: false });
    return;
  }
  const r = S.narrow ? 4.5 : 6;
  S.dots
    .transition()
    .delay((d, i) => 100 + i * 55)
    .duration(420)
    .ease(d3.easeBackOut.overshoot(1.6))
    .attr("r", r);
  S.extra.transition().delay(1000).duration(420).attr("opacity", st.ends ? 0.3 : 1);
  S.extraLabels.transition().delay(1000).duration(420).attr("opacity", st.ends ? 0 : 1);
  if (st.fit) {
    S.fitA.transition().delay(900).duration(500).attr("opacity", 1);
    S.fitB.transition().delay(900).duration(500).attr("opacity", st.metric === "decay" ? 1 : 0);
  }
}

// What each step points at on the chart. Drawn after the step's morph has settled.
export function highlight(step, { animate }) {
  if (!S) return;
  const o = overlay(S.g, animate ? 900 : 0);
  if (!S.intro) return;
  const D = S.data;
  const ses = D.sessions.sessions;
  const xd = (d) => S.x(parseDay(d));
  const fit = (key) => S.fitPts(key);
  const secRow = (section, feature, estimand) =>
    D.sections.find((s) => s.section === section && s.feature === feature && s.estimand === estimand && s.date_set === "full");
  const secBox = (s, text, anchor = "start") => {
    const [x0, x1] = S.L.span(s.lo_midi, s.hi_midi);
    const [d0, d1] = S.y.domain();
    const c = (v) => Math.max(d0, Math.min(d1, v));
    box(o, x0 + 2, S.y(c(s.ci_hi)), x1 - 2, S.y(c(s.ci_lo)), text, { anchor });
  };

  if (step === "decay-dots") {
    const lo = d3.least(ses, (s) => s.decay);
    const hi = d3.greatest(ses, (s) => s.decay);
    ring(o, xd(lo.date), S.y(lo.decay), { text: `${shortDate(lo.date)}: ${signed(lo.decay)}`, dx: 18, dy: 5 });
    ring(o, xd(hi.date), S.y(hi.decay), { text: `${shortDate(hi.date)}: ${signed(hi.decay)}`, dx: -18, dy: 5, anchor: "end" });
  } else if (step === "decay-fit" || step === "bright") {
    const key = step === "bright" ? "bright" : "decay";
    const f = fit(key);
    const a = f[0];
    const b = key === "bright" ? f[Math.max(0, S.split - 1)] : f[f.length - 1];
    o.append("line")
      .attr("x1", S.x(a[0]))
      .attr("x2", S.x(b[0]) + 14)
      .attr("y1", S.y(a[1]))
      .attr("y2", S.y(a[1]))
      .attr("stroke", C.ink)
      .attr("stroke-dasharray", "3 4");
    const est = key === "bright" ? D.findings.B1 : D.findings.D1;
    bracket(o, S.x(b[0]) + 14, S.y(a[1]), S.y(b[1]), `${signed(est.value)}, ${key === "bright" ? "Nov 17 to Jun 8" : "Nov 17 to Sep 25"}`);
  } else if (step === "bright-ends") {
    for (const d of ["2025-11-17", "2026-09-25"]) {
      const s = ses.find((v) => v.date === d);
      ring(o, xd(d), S.y(s.bright), { r: 12 });
    }
  } else if (step === "bright-map") {
    const { rowY, rowH, edges, keys } = S.map;
    const col = (m) => keys.indexOf(m);
    const xa = edges[col(21)][0];
    const xb = edges[col(73)][1];
    box(o, xa, rowY(0), xb, rowY(3) + rowH, "Early sessions: mostly blue (duller)", { anchor: "start" });
    box(o, xa, rowY(8), xb, rowY(13) + rowH, "Spring: mostly gold (brighter)", { above: false });
  } else if (step === "sections") {
    const b = secRow("bass", "sc_rel", "B1");
    const tr = secRow("treble", "sc_rel", "B1");
    secBox(b, `Bass: ${signed(b.value)}`);
    secBox(tr, `Treble: ${signed(tr.value)}`, "end");
  } else if (step === "sections-ring") {
    const b = secRow("bass", "fixed_hl1", "D1");
    const tr = secRow("treble", "fixed_hl1", "D1");
    secBox(b, `Bass: ${signed(b.value)} (±${b.pm.toFixed(0)}%)`);
    secBox(tr, `Treble: ${signed(tr.value)} (±${tr.pm.toFixed(0)}%)`, "end");
  }
}
