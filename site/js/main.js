// Loads the exported data, fills every number in the text from it, and draws the charts.
import { pm, upm, signed, thousands } from "./format.js";
import { mountStory } from "./scrolly.js";
import { prepareDrawIn, onFirstView } from "./motion.js";
import { d3 } from "./theme.js";
import { mountToc } from "./toc.js";

const DATA = ["findings", "sessions", "sections", "perkey", "perkey_sessions", "use", "key_use", "humidity", "wander", "wander_notes", "spectra", "clips"];
const CHARTS = ["timeline", "spectra", "key_use"];
const SCENES = ["changed", "open"];
const DRAW_IN = new Set(["timeline"]);

async function load() {
  const entries = await Promise.all(
    DATA.map(async (name) => {
      // revalidate every load: the page text and its numbers must come from the same version
      const r = await fetch(`site/data/${name}.json`, { cache: "no-cache" });
      if (!r.ok) throw new Error(`site/data/${name}.json: ${r.status}`);
      return [name, await r.json()];
    }),
  );
  return Object.fromEntries(entries);
}

function fillValue(token, data) {
  const f = data.findings;
  const parts = token.split(":");
  const fmt = { pm, upm };
  if (parts[0] === "count") {
    const c = data.sessions.counts;
    const v = c[parts[1]];
    if (parts[1] === "notes") return thousands(Math.round(v / 100) * 100);
    if (parts[1] === "measurements") return thousands(Math.floor(v / 1000) * 1000);
    return thousands(v);
  }
  if (parts[0] === "jk") return `${signed(f.D1_jackknife[0])} and ${signed(f.D1_jackknife[1])}`;
  if (parts[0] === "sec") {
    const [, section, estimand, style] = parts;
    const feature = estimand === "D1" ? "fixed_hl1" : "sc_rel";
    const row = data.sections.find(
      (s) => s.section === section && s.estimand === estimand && s.feature === feature && s.date_set === "full",
    );
    return fmt[style](row);
  }
  if (parts[0] === "secdf" || parts[0] === "secn") {
    const [, section, estimand, style] = parts;
    const feature = estimand === "D1" ? "fixed_hl1" : "sc_rel";
    const ds = parts[0] === "secdf" ? "drop_first" : "full";
    const row = data.sections.find(
      (s) => s.section === section && s.estimand === estimand && s.feature === feature && s.date_set === ds,
    );
    return parts[0] === "secn" ? String(row.n_series) : fmt[style](row);
  }
  if (parts[0] === "pmonly") return `±${f[parts[1]].pm.toFixed(1)}%`;
  if (parts[0] === "first_plays") return thousands(Math.round(data.use.sessions[0].log / 1000) * 1000);
  if (parts[0] === "early_unlogged") return thousands(Math.round(data.use.early_unlogged / 1000) * 1000);
  if (parts[0] === "counter_first") return thousands(data.use.counter[0].plays);
  if (parts[0] === "april") return thousands(data.use.april[parts[1]]);
  if (parts[0] === "low_bass_pass") return `${Math.round(f.low_bass_pass[parts[1]] * 100)}%`;
  if (parts[0] === "corr_no_last") return data.use.corr_no_last.toFixed(2);
  if (parts[0] === "mic_corr") return `${f.mic_resid_corr < 0 ? "\u2212" : ""}${Math.abs(f.mic_resid_corr).toFixed(2)}`;
  if (parts[0] === "srange") {
    const v = data.sessions.sessions.map((s) => s[parts[1]]);
    return `${signed(Math.min(...v))} to ${signed(Math.max(...v))}`;
  }
  if (parts[0] === "extra") return signed(data.sessions.extra[0][parts[1]]);
  if (parts[0] === "register_p") return String(f.register_test_p);
  if (parts[0] === "corr") return data.use.corr.toFixed(2);
  if (parts[0] === "humidity") return `${Math.round(data.humidity.missing_share * 100)}%`;
  if (parts[0] === "dose") return pm(f.dose_response[parts[1]]);
  if (f[parts[0]] && fmt[parts[1]]) return fmt[parts[1]](f[parts[0]]);
  throw new Error(`unknown fill token ${token}`);
}

function fill(data) {
  for (const el of document.querySelectorAll("[data-fill]")) {
    el.textContent = fillValue(el.dataset.fill, data);
  }
}

function mountCharts(data, modules) {
  for (const fig of document.querySelectorAll("figure[data-chart]")) {
    const name = fig.dataset.chart;
    const mod = modules[name];
    let el = fig.querySelector(":scope > .chart");
    if (!el) {
      el = document.createElement("div");
      el.className = "chart";
      fig.prepend(el);
    }
    el.classList.remove("loading");
    el.style.height = "";
    const draw = () => mod.render(el, data, fig);
    draw();
    if (DRAW_IN.has(name)) onFirstView(el, prepareDrawIn(d3.select(el).select("svg")));
    let last = el.clientWidth;
    let timer;
    new ResizeObserver(() => {
      if (el.clientWidth === last) return;
      last = el.clientWidth;
      clearTimeout(timer);
      timer = setTimeout(draw, 120);
    }).observe(el);
  }
}

function placeholders() {
  for (const fig of document.querySelectorAll("figure[data-chart]")) {
    if (fig.querySelector(":scope > .chart")) continue;
    const el = document.createElement("div");
    el.className = "chart loading";
    el.style.height = "260px";
    fig.prepend(el);
  }
}

async function main() {
  mountToc();
  placeholders();
  const data = await load();
  fill(data);
  const modules = Object.fromEntries(
    await Promise.all(CHARTS.map(async (n) => [n, await import(`./charts/${n}.js`)])),
  );
  mountCharts(data, modules);
  const scenes = Object.fromEntries(
    await Promise.all(SCENES.map(async (n) => [n, await import(`./scenes/${n}.js`)])),
  );
  for (const story of document.querySelectorAll(".story[data-story]")) {
    mountStory(story, scenes[story.dataset.story], data);
  }
  document.documentElement.dataset.ready = "true";
}

main().catch((err) => {
  console.error(err);
  for (const el of document.querySelectorAll(".chart.loading")) {
    el.classList.remove("loading");
    el.textContent = "This chart couldn't load. Reload the page to try again.";
  }
});
