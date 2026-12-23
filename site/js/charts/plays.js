// Change for each key against how many times it was played, coloured by string section.
import { d3, C, SECTION, NOTE, frame, percentAxis, hover, yLabel } from "../theme.js";
import { signed, thousands } from "../format.js";
import { featureToggle, sectionLegend } from "./controls.js";

export function render(el, data, fig) {
  const feat = featureToggle(fig, el, () => render(el, data, fig));
  sectionLegend(fig, el);
  const keys = data.perkey.filter((k) => k.feature === feat.key);
  const { g, w, h } = frame(el, { height: el.clientWidth < 520 ? 288 : 330, margin: { top: 12, right: 14, bottom: 46, left: 66 } });
  const x = d3.scaleLog().domain([500, 100000]).range([0, w]);
  const y = d3.scaleLinear().domain(feat.domain).range([h, 0]);
  percentAxis(g, y, w, { ticks: 6 });
  const ticks = [1000, 3000, 10000, 30000, 100000];
  g.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${h})`)
    .call(
      d3
        .axisBottom(x)
        .tickValues(ticks)
        .tickFormat((v) => `${v / 1000}k`)
        .tickSize(5)
        .tickSizeOuter(0),
    );
  g.append("text")
    .attr("class", "lab")
    .attr("x", w)
    .attr("y", h + 38)
    .attr("text-anchor", "end")
    .text(`Notes on this key in the play log, ${feat.window} (log scale)`);

  yLabel(g, `Change in ${feat.label.toLowerCase()} (%)`, h, 66);
  const [d0, d1] = feat.domain;
  // off-scale keys sit at the edge with a dark ring (same marker as the keyboard chart)
  const off = (k) => k.value < d0 || k.value > d1;
  const dots = g
    .append("g")
    .selectAll("path")
    .data(keys)
    .join("path")
    .attr("transform", (k) => `translate(${x(Math.max(500, k.plays))},${y(Math.max(d0, Math.min(d1, k.value)))})`)
    .attr("d", d3.symbol(d3.symbolCircle, 56)())
    .attr("fill", (k) => SECTION[k.section].color)
    .attr("fill-opacity", 0.85)
    .attr("stroke", (k) => (off(k) ? C.ink : C.surface))
    .attr("stroke-width", (k) => (off(k) ? 2 : 1.5));
  const legend = fig.querySelector(":scope > .legend");
  if (legend && !legend.querySelector(".offscale")) {
    legend.insertAdjacentHTML(
      "beforeend",
      `<li class="offscale"><span class="sw" style="background:#fff;border:2px solid ${C.ink};box-sizing:border-box"></span>Dark ring at the edge: off the scale (hover for its value)</li>`,
    );
  }
  hover(
    dots,
    (k) =>
      `<b>${NOTE(k.midi)}</b> (${SECTION[k.section].name})<br>${thousands(k.plays)} notes in the play log<br>${feat.label} change, ${feat.window} (fitted): ${signed(k.value)}, 95% CI ${signed(k.ci_lo)} to ${signed(k.ci_hi)}`,
  );
  const api = { g, x, y, w, h, keys, feat };
  el._api = api;
  el.dispatchEvent(new CustomEvent("redrawn"));
  return api;
}
