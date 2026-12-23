// One note's partial spectrum, session by session. Bars are each partial's share of the note's
// energy; the outline is each partial's middle value across the sessions; "Change" shows each
// partial's difference from that middle value. "Play" goes through the sessions with each one's
// recording (analysis/clips.py); a clip is downloaded only when its turn comes.
import { d3, C, frame, hover, parseDay, yLabel } from "../theme.js";
import { dur } from "../motion.js";

const DULL = "#1f5f99";
const BRIGHT = "#a0720a";
const FLOOR = -60;
const MAX_K = { A1: 40, A3: 23, A5: 6, A6: 4 };
const SECTION_OF = { A1: "bass", A3: "tenor", A5: "low treble", A6: "treble" };
const fmtDay = d3.timeFormat("%b %-d, %Y");

const STALLED = 10000; // ms without sound before giving up on a clip

const state = { note: "A1", mode: "spectrum", i: 0, playing: false, finished: false, run: 0, timer: null };

function median(xs) {
  const s = xs.filter((v) => v != null).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function noteModel(data, note) {
  const n = data.spectra.notes.find((x) => x.note === note);
  const kmax = MAX_K[note];
  const sessions = n.sessions.map((s) => {
    const m = new Map(s.partials);
    return { ...s, byK: d3.range(1, kmax + 1).map((k) => (m.has(k) ? m.get(k) : null)) };
  });
  const med = d3.range(kmax).map((i) => median(sessions.map((s) => s.byK[i])));
  return { ...n, kmax, sessions, med, scMed: median(sessions.map((s) => s.sc_rel)) };
}

function controls(fig, data, rerender) {
  if (fig.querySelector(".spec-controls")) return;
  const box = document.createElement("div");
  box.className = "spec-controls";
  box.innerHTML = `
    <div class="toggle" role="group" aria-label="Note">
      ${data.spectra.notes
        .map((n) => `<button type="button" data-note="${n.note}" aria-pressed="${n.note === state.note}">${n.note}<span class="sub"> ${SECTION_OF[n.note]}</span></button>`)
        .join("")}
    </div>
    <div class="toggle" role="group" aria-label="View">
      <button type="button" data-mode="spectrum" aria-pressed="true">Spectrum</button>
      <button type="button" data-mode="change" aria-pressed="false">Change vs. middle</button>
    </div>
    <div class="player">
      <button type="button" class="play">Play</button>
      <input type="range" min="0" value="0" step="1" aria-label="Session">
      <output class="when"></output>
      <audio preload="none"></audio>
    </div>`;
  fig.insertBefore(box, fig.firstChild);
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.note) {
      stop(box);
      state.note = b.dataset.note;
      for (const x of box.querySelectorAll("[data-note]")) x.setAttribute("aria-pressed", String(x === b));
      rerender(false);
    } else if (b.dataset.mode) {
      state.mode = b.dataset.mode;
      for (const x of box.querySelectorAll("[data-mode]")) x.setAttribute("aria-pressed", String(x === b));
      rerender(true);
    } else if (b.classList.contains("play")) {
      if (state.playing) stop(box);
      else start(box, data, rerender);
    }
  });
  box.querySelector("input").addEventListener("input", (e) => {
    stop(box);
    state.i = +e.target.value;
    rerender(true);
  });
}

function stop(box) {
  state.run += 1; // anything still pending from the last run is now ignored
  clearTimeout(state.timer);
  state.playing = false;
  state.finished = false;
  box.querySelector("audio").pause();
  box.querySelector(".play").textContent = "Play";
}

function start(box, data, rerender) {
  const { sessions } = noteModel(data, state.note);
  const { files } = data.clips[state.note];
  const audio = box.querySelector("audio");
  if (state.finished) state.i = 0; // after a full run, start again
  state.finished = false;
  const run = ++state.run;
  const current = () => run === state.run;
  state.playing = true;
  box.querySelector(".play").textContent = "Pause";

  const next = () => {
    if (!current()) return;
    if (state.i >= sessions.length - 1) {
      stop(box);
      state.finished = true;
      return;
    }
    state.i += 1;
    playSession();
  };
  const failed = () => {
    if (!current()) return;
    stop(box);
    box.querySelector(".when").textContent = "The recording couldn't play. Press Play to try again.";
  };
  const watch = () => {
    if (!current()) return;
    clearTimeout(state.timer);
    state.timer = setTimeout(failed, STALLED);
  };
  audio.onended = next;
  audio.onerror = failed;
  audio.ontimeupdate = watch;
  // paused from outside the page, such as by a phone's own controls
  audio.onpause = () => {
    if (current() && !audio.ended) stop(box);
  };
  const playSession = () => {
    clearTimeout(state.timer);
    rerender(true);
    const src = files[sessions[state.i].date];
    if (!src) {
      state.timer = setTimeout(next, 1000);
      return;
    }
    audio.src = src;
    watch();
    audio.play().catch((e) => {
      if (e.name !== "AbortError") failed();
    });
  };
  playSession();
}

export function render(el, data, fig) {
  const rerender = (animate) => draw(el, data, fig, animate);
  controls(fig, data, rerender);
  draw(el, data, fig, false);
}

function draw(el, data, fig, animate) {
  const M = noteModel(data, state.note);
  state.i = Math.min(state.i, M.sessions.length - 1);
  const cur = M.sessions[state.i];
  const box = fig.querySelector(".spec-controls");
  const slider = box.querySelector("input");
  slider.max = M.sessions.length - 1;
  slider.value = state.i;
  box.querySelector(".when").textContent = `${fmtDay(parseDay(cur.date))}, session ${state.i + 1} of ${M.sessions.length}`;

  const narrow = el.clientWidth < 560;
  const { svg, g, w, h } = frame(el, { height: narrow ? 330 : 380, margin: { top: 14, right: 12, bottom: narrow ? 132 : 118, left: 68 } });
  const t = svg.transition().duration(animate ? dur(450) : 0).ease(d3.easeCubicInOut);
  const x = d3
    .scaleBand()
    .domain(d3.range(1, M.kmax + 1))
    .range([0, w])
    .paddingInner(M.kmax > 20 ? 0.15 : 0.3);
  const change = state.mode === "change";
  const y = change ? d3.scaleLinear().domain([-6, 6]).range([h, 0]) : d3.scaleLinear().domain([FLOOR, 0]).range([h, 0]);

  // axes
  const ty = change ? [-6, -3, 0, 3, 6] : [-60, -40, -20, 0];
  g.append("g").attr("class", "grid").selectAll("line").data(ty).join("line").attr("x2", w).attr("y1", y).attr("y2", y);
  g.append("g")
    .attr("class", "axis")
    .call(
      d3
        .axisLeft(y)
        .tickValues(ty)
        .tickFormat((v) => (change ? (v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v)} dB`) : `${v} dB`))
        .tickSize(0)
        .tickPadding(8),
    )
    .call((a) => a.select(".domain").remove());
  const every = M.kmax > 20 ? 5 : 1;
  g.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${h})`)
    .call(
      d3
        .axisBottom(x)
        .tickValues(d3.range(1, M.kmax + 1).filter((k) => k === 1 || k % every === 0))
        .tickSize(4),
    );
  g.append("text")
    .attr("class", "lab")
    .attr("x", w)
    .attr("y", h + 32)
    .attr("text-anchor", "end")
    .text("Partial number (1 = fundamental)");
  yLabel(g, change ? "Change vs. middle value (dB)" : `Share of ${M.note}'s energy (dB)`, h, 68);
  if (change) g.append("line").attr("class", "zero").attr("x2", w).attr("y1", y(0)).attr("y2", y(0));

  // bars for the current session
  const vals = cur.byK.map((v, i) => ({ k: i + 1, v, med: M.med[i] }));
  const bars = g
    .append("g")
    .selectAll("rect")
    .data(vals)
    .join("rect")
    .attr("x", (d) => x(d.k))
    .attr("width", x.bandwidth())
    .attr("rx", Math.min(3, x.bandwidth() / 3));
  const prev = el._prev?.note === M.note && el._prev?.mode === state.mode ? el._prev.vals : null;
  const yv = (d) => {
    if (d.v == null) return change ? y(0) : h;
    if (change) return d.med == null ? y(0) : y(Math.max(-6, Math.min(6, d.v - d.med)));
    return y(Math.max(FLOOR, d.v));
  };
  const base = change ? y(0) : h;
  const top = (d) => Math.min(yv(d), base);
  const ht = (d) => Math.abs(yv(d) - base);
  if (prev) {
    bars.attr("y", (d, i) => Math.min(prev[i], base)).attr("height", (d, i) => Math.abs(prev[i] - base));
  } else {
    bars.attr("y", base).attr("height", 0);
  }
  bars
    .attr("fill", (d) => (change ? (d.v != null && d.med != null && d.v >= d.med ? BRIGHT : DULL) : C.steel))
    .attr("opacity", (d) => (d.v == null ? 0 : 1))
    .transition(t)
    .attr("y", top)
    .attr("height", ht);
  el._prev = { note: M.note, mode: state.mode, vals: vals.map(yv) };
  hover(bars, (d) =>
    d.v == null
      ? `<b>Partial ${d.k}</b><br>Not measured this session: one of the two microphones didn't pick it up clearly above the room's background noise`
      : change
        ? `<b>Partial ${d.k}</b><br>${d.v - d.med >= 0 ? "+" : "−"}${Math.abs(d.v - d.med).toFixed(1)} dB vs. its middle value across the sessions`
        : `<b>Partial ${d.k}</b><br>${d.v.toFixed(1)} dB of the note's energy (middle value across sessions ${d.med?.toFixed(1)} dB)`,
  );

  // partials not measured this session: a dashed outline where the bar would usually be
  const missing = vals.filter((d) => d.v == null && d.med != null);
  const mg = g
    .append("g")
    .selectAll("rect")
    .data(missing)
    .join("rect")
    .attr("x", (d) => x(d.k))
    .attr("width", x.bandwidth())
    .attr("y", (d) => (change ? y(1.5) : y(Math.max(FLOOR, d.med))))
    .attr("height", (d) => (change ? y(-1.5) - y(1.5) : h - y(Math.max(FLOOR, d.med))))
    .attr("fill", "none")
    .attr("stroke", C.ink)
    .attr("stroke-width", 1.25)
    .attr("stroke-dasharray", "3 3");
  hover(mg, (d) => `<b>Partial ${d.k}</b><br>Not measured this session: one of the two microphones didn't pick it up clearly above the room's background noise`);
  g.selectAll("text.nm")
    .data(missing)
    .join("text")
    .attr("class", "lab nm")
    .attr("x", (d) => x(d.k))
    .attr("y", (d) => (change ? y(1.5) : y(Math.max(FLOOR, d.med))) - 6)
    .attr("text-anchor", "start")
    .attr("stroke", "#fff")
    .attr("stroke-width", 3)
    .style("paint-order", "stroke")
    .style("font-size", "11px")
    .text("not measured");

  // middle-value outline (spectrum view)
  if (!change) {
    g.append("g")
      .selectAll("line")
      .data(vals.filter((d) => d.med != null))
      .join("line")
      .attr("x1", (d) => x(d.k) - 1)
      .attr("x2", (d) => x(d.k) + x.bandwidth() + 1)
      .attr("y1", (d) => y(Math.max(FLOOR, d.med)))
      .attr("y2", (d) => y(Math.max(FLOOR, d.med)))
      .attr("stroke", C.ink)
      .attr("stroke-width", 1.5);
    // brightness marker: the centroid, in partial numbers
    if (cur.sc_rel) {
      const cx = (k) => x(1) + (k - 1) * x.step() + x.bandwidth() / 2;
      const mk = g.append("g").attr("transform", `translate(${cx(el._prevSc ?? cur.sc_rel)},0)`);
      mk.append("line").attr("y1", 0).attr("y2", h).attr("stroke", BRIGHT).attr("stroke-width", 2).attr("stroke-dasharray", "4 3");
      mk.append("text")
        .attr("class", "lab ink")
        .attr("x", 5)
        .attr("y", 12)
        .text(`Brightness ${cur.sc_rel.toFixed(2)}`);
      mk.transition(t).attr("transform", `translate(${cx(cur.sc_rel)},0)`);
      el._prevSc = cur.sc_rel;
    }
  }

  // brightness over the sessions, with the current one ringed
  const sy0 = h + (narrow ? 66 : 52);
  const sh = 46;
  const sx = d3
    .scaleTime()
    .domain([new Date("2025-11-01T00:00"), new Date("2026-10-12T00:00")])
    .range([0, w]);
  const scs = M.sessions.filter((s) => s.sc_rel != null);
  const ext = d3.extent(scs, (s) => s.sc_rel);
  const pad = (ext[1] - ext[0]) * 0.15 || 0.05;
  const syy = d3
    .scaleLinear()
    .domain([ext[0] - pad, ext[1] + pad])
    .range([sy0 + sh, sy0]);
  g.append("text")
    .attr("class", "lab")
    .attr("x", 0)
    .attr("y", sy0 - 8)
    .text(narrow ? `${M.note} brightness by session; middle ${M.scMed.toFixed(2)}` : `${M.note} brightness at each session (centroid, in partial numbers); middle value ${M.scMed.toFixed(2)}`);
  g.append("line").attr("x2", w).attr("y1", syy(M.scMed)).attr("y2", syy(M.scMed)).attr("stroke", C.rule).attr("stroke-dasharray", "3 4");
  const sd = g
    .append("g")
    .selectAll("circle")
    .data(scs)
    .join("circle")
    .attr("cx", (s) => sx(parseDay(s.date)))
    .attr("cy", (s) => syy(s.sc_rel))
    .attr("r", (s) => (s.date === cur.date ? 6 : 3.5))
    .attr("fill", (s) => (s.date === cur.date ? C.surface : C.ink))
    .attr("stroke", C.ink)
    .attr("stroke-width", (s) => (s.date === cur.date ? 2.5 : 0))
    .style("cursor", "pointer")
    .on("click", (e, s) => {
      stop(box);
      state.i = M.sessions.indexOf(s);
      draw(el, data, fig, true);
    });
  hover(sd, (s) => `<b>${fmtDay(parseDay(s.date))}</b><br>Brightness ${s.sc_rel.toFixed(2)} (middle value ${M.scMed.toFixed(2)})<br>Click to show this session`);
  const miss = M.missing.map(parseDay);
  g.append("g")
    .selectAll("text")
    .data(miss)
    .join("text")
    .attr("class", "lab")
    .attr("x", (d) => sx(d))
    .attr("y", sy0 + sh + 16)
    .attr("text-anchor", "middle")
    .style("font-size", "11px")
    .text("Jun 8: no audio");
}
