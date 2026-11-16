// "What we can't rule out": the pinned graphic crossfades between four charts,
// each drawn in the first time it is shown.
import { d3 } from "../theme.js";
import { dur, prepareDrawIn } from "../motion.js";
import * as use from "../charts/use.js";
import * as plays from "../charts/plays.js";
import * as humidity from "../charts/humidity.js";
import * as wander from "../charts/wander.js";

const LAYERS = { use, plays, humidity, wander };
const TITLES = {
  use: "Notes played since delivery, at each session (estimated from the key counter)",
  plays: "Change per key (fitted; 0 = no change) vs. notes played on that key over the same period",
  humidity: "Room relative humidity, every 12 hours",
  wander: "Spread of one note's ring time (median standard deviation): same day vs. across sessions",
};

let S = null;

export function title(step) {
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
