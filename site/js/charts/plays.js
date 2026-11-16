// Change for each key against how many times it was played, coloured by string section.
import { d3, C, SECTION, NOTE, frame, percentAxis, hover } from "../theme.js";
import { signed, thousands } from "../format.js";
import { featureToggle, sectionLegend } from "./controls.js";

export function render(el, data, fig) {
  const feat = featureToggle(fig, el, () => render(el, data, fig));
  sectionLegend(fig, el);
  const keys = data.perkey.filter((k) => k.feature === feat.key);
  const { g, w, h } = frame(el, { height: 330, margin: { top: 30, right: 14, bottom: 46, left: 50 } });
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
    .text(`Notes played on this key, ${feat.window} (log scale)`);

  g.append("text")
    .attr("class", "lab ink")
    .attr("x", -50)
    .attr("y", -14)
    .text(`Change in ${feat.label.toLowerCase()} per key, ${feat.window}, fitted (%)`);
  const [d0, d1] = feat.domain;
  const dots = g
    .append("g")
    .selectAll("path")
    .data(keys)
    .join("path")
    .attr("transform", (k) => `translate(${x(Math.max(500, k.plays))},${y(Math.max(d0, Math.min(d1, k.value)))})`)
    .attr("d", (k) => {
      if (k.value > d1) return d3.symbol(d3.symbolTriangle, 50)();
      if (k.value < d0) return "M0,5L-5.5,-4L5.5,-4Z";
      return d3.symbol(d3.symbolCircle, 56)();
    })
    .attr("fill", (k) => SECTION[k.section].color)
    .attr("fill-opacity", 0.85)
    .attr("stroke", C.surface)
    .attr("stroke-width", 1.5);
  hover(
    dots,
    (k) =>
      `<b>${NOTE(k.midi)}</b> (${SECTION[k.section].name})<br>Played ${thousands(k.plays)} times<br>${feat.label} change, ${feat.window} (fitted): ${signed(k.value)}, 95% CI ${signed(k.ci_lo)} to ${signed(k.ci_hi)}`,
  );
  const api = { g, x, y, w, h, keys, feat };
  el._api = api;
  el.dispatchEvent(new CustomEvent("redrawn"));
  return api;
}
