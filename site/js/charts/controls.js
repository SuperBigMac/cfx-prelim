// Small HTML controls shared by charts: a two-way toggle and a legend, both placed above the chart.
import { SECTIONS } from "../theme.js";

export const FEATURES = [
  { key: "sc_rel", label: "Brightness", window: "November to June", domain: [-6, 16] },
  { key: "fixed_hl1", label: "Ring time", window: "November to September", domain: [-50, 70] },
];

// Returns the selected feature key; calls redraw() when it changes.
export function featureToggle(fig, el, redraw) {
  let bar = fig.querySelector(":scope > .toggle");
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "toggle";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Measure shown");
    bar.innerHTML = FEATURES.map(
      (f, i) => `<button type="button" data-feature="${f.key}" aria-pressed="${i === 0}">${f.label}</button>`,
    ).join("");
    fig.insertBefore(bar, fig.firstChild);
    fig.dataset.feature = FEATURES[0].key;
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.dataset.feature === fig.dataset.feature) return;
      fig.dataset.feature = b.dataset.feature;
      for (const x of bar.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b));
      redraw();
    });
  }
  return FEATURES.find((f) => f.key === fig.dataset.feature);
}

export function sectionLegend(fig, el, { wound = false } = {}) {
  let ul = fig.querySelector(":scope > .legend");
  if (ul) return;
  ul = document.createElement("ul");
  ul.className = "legend";
  ul.innerHTML =
    SECTIONS.map((s) => `<li><span class="sw" style="background:${s.color}"></span>${s.name}</li>`).join("") +
    (wound
      ? `<li><span class="sw bar" style="background:repeating-linear-gradient(135deg,#b4561e55 0 2px,transparent 2px 5px);border:1px solid #b4561e88"></span>Wound strings</li>`
      : "");
  el.before(ul);
}

export function simpleLegend(fig, el, items) {
  if (fig.querySelector(":scope > .legend")) return;
  const ul = document.createElement("ul");
  ul.className = "legend";
  ul.innerHTML = items.map((i) => `<li><span class="sw bar" style="background:${i.color}"></span>${i.label}</li>`).join("");
  el.before(ul);
}
