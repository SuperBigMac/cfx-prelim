// "What we can't rule out": the pinned graphic crossfades between four charts,
// each drawn in the first time it is shown.
import { d3 } from "../theme.js";
import { dur, prepareDrawIn } from "../motion.js";
import { overlay, box } from "../highlight.js";
import * as use from "../charts/use.js";
import * as plays from "../charts/plays.js";
import * as humidity from "../charts/humidity.js";
import * as wander from "../charts/wander.js";

const LAYERS = { use, plays, humidity, wander };
const TITLES = {
  use: "Notes played since delivery, at each session (estimated from the key counter)",
  plays: "Change per key vs. notes played on that key over the same period",
  humidity: "Room relative humidity, every 12 hours",
  wander: "Ring time of three notes at each session, and six strikes of each on one day",
};

let S = null;

export function title(step) {
  if (step === "plays") {
    const f = S?.layers.plays.layer.dataset.feature === "fixed_hl1" ? ["ring time", "Nov 17 to Sep 25"] : ["brightness", "Nov 17 to Jun 8"];
    return `Change in ${f[0]} per key, ${f[1]} (fitted), vs. notes played on that key over the same period`;
  }
  return TITLES[step];
}

export function render(el, data) {
  d3.select(el).selectAll("*").remove();
  const layers = {};
  for (const [name, mod] of Object.entries(LAYERS)) {
    const layer = document.createElement("div");
    layer.className = "layer";
    layer.dataset.layer = name;
    const chart = document.createElement("div");
    chart.className = "chart";
    layer.append(chart);
    el.append(layer);
    mod.render(chart, data, layer);
    layers[name] = { layer, chart, mod, play: null };
    chart.addEventListener("redrawn", () => {
      if (S?.active !== name) return;
      highlight(name, { animate: false });
      const t = el.closest(".story")?.querySelector(".graphic-title");
      if (t) t.textContent = title(name);
    });
  }
  const shown = S?.shown || new Set();
  const introDone = S?.introDone || false;
  // charts not shown yet start hidden and draw in when first shown; redraws after a resize don't replay
  for (const [name, L] of Object.entries(layers)) {
    if (!shown.has(name)) L.play = prepareDrawIn(d3.select(L.chart).select("svg"));
  }
  S = { el, data, layers, shown, introDone, active: null };
}

export function update(step, { animate }) {
  if (!S) return;
  for (const [name, L] of Object.entries(S.layers)) {
    const on = name === step;
    L.layer.classList.toggle("on", on);
    L.layer.setAttribute("aria-hidden", String(!on));
    L.layer.style.transitionDuration = animate ? `${dur(450)}ms` : "0ms";
  }
  S.active = step;
  if (S.introDone) playLayer(step, animate);
}

function playLayer(step, animate) {
  const L = S.layers[step];
  S.shown.add(step);
  if (!L.play) return;
  const play = L.play;
  L.play = null;
  if (animate) setTimeout(play, dur(200));
  else play();
}

export function intro(step) {
  if (!S) return;
  S.introDone = true;
  playLayer(step, true);
}

// What each step points at. Charts expose their scales on el._api.
export function highlight(step, { animate }) {
  if (!S) return;
  const L = S.layers[step];
  const api = L?.chart._api;
  if (!api) return;
  const o = api.g ? overlay(api.g, animate ? 650 : 0) : null;
  if (step === "use") {
    const p = api.pts;
    const a = p[p.length - 2];
    const b = p[p.length - 1];
    box(o, api.x(a.d), api.y(Math.max(a.plays, b.plays)), api.x(b.d), api.y(Math.min(a.plays, b.plays)), "Summer: estimated from the play log", { above: false, anchor: "end" });
  } else if (step === "plays") {
    // bring the bass and treble forward, fade the rest, and label each group where it sits
    const bright = api.feat.key === "sc_rel";
    const focus = new Set(["bass", "treble"]);
    api.g.selectAll("path").filter((k) => k && k.section).transition().duration(dur(animate ? 400 : 0))
      .attr("fill-opacity", (k) => (focus.has(k.section) ? 1 : 0.15));
    const [d0, d1] = api.y.domain();
    const c = (v) => Math.max(d0, Math.min(d1, v));
    for (const sec of ["bass", "treble"]) {
      const ks = api.keys.filter((k) => k.section === sec);
      const cx = d3.median(ks, (k) => api.x(Math.max(500, k.plays)));
      const top = d3.min(ks, (k) => api.y(c(k.value)));
      const text = sec === "bass" ? (bright ? "Bass: played little, brightened" : "Bass") : bright ? "Treble: played little, barely changed" : "Treble";
      o.append("text").attr("class", "lab strong").attr("x", cx).attr("y", Math.max(12, top - 10)).attr("text-anchor", "middle").style("font-size", "13px").attr("stroke", "#fff").attr("stroke-width", 4).style("paint-order", "stroke").text(text);
    }
  } else if (step === "humidity") {
    if (api.band) box(o, api.x(api.last), 0, api.w, api.h);
    const gaps = [];
    for (let i = 1; i < api.pts.length; i++) {
      if (api.pts[i].t - api.pts[i - 1].t > 2 * 864e5) gaps.push([api.pts[i - 1].t, api.pts[i].t]);
    }
    for (const [a, b] of gaps) box(o, api.x(a), api.y(62), api.x(b), api.y(28));
  } else if (step === "wander") {
    // the tight same-day clusters
    for (const c of api.clusters) {
      const oc = overlay(c.g, animate ? 650 : 0);
      box(oc, c.x0, c.y0, c.x1, c.y1);
    }
  }
}
