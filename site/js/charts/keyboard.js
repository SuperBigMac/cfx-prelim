// Change for each key above the keyboard, with each string section's estimate and 95% interval.
import { d3, C, SECTIONS, SECTION, NOTE, frame, percentAxis, hover, keyLayout, drawKeys } from "../theme.js";
import { pm, signed, thousands } from "../format.js";
import { featureToggle, sectionLegend } from "./controls.js";

export function render(el, data, fig) {
  const feat = featureToggle(fig, el, () => render(el, data, fig));
  sectionLegend(fig, el, { wound: true });
  const estimand = feat.key === "fixed_hl1" ? "D1" : "B1";
  const keys = data.perkey.filter((k) => k.feature === feat.key);
  const secs = data.sections.filter((s) => s.feature === feat.key && s.estimand === estimand && s.date_set === "full");

  const narrow = el.clientWidth < 560;
  const plotH = narrow ? 220 : 280;
  const keysH = narrow ? 36 : 52;
  const margin = { top: 22, right: 8, bottom: keysH + 44, left: 50 };
  const { g, w, h } = frame(el, { height: plotH + margin.top + margin.bottom, margin });
  const y = d3.scaleLinear().domain(feat.domain).range([h, 0]);
  const L = keyLayout(w);
  const defs = g.append("defs");
  const pid = `hatch-${feat.key}`;
  defs
    .append("pattern")
    .attr("id", pid)
    .attr("patternUnits", "userSpaceOnUse")
    .attr("width", 7)
    .attr("height", 7)
    .attr("patternTransform", "rotate(45)")
    .append("line")
    .attr("x1", 0)
    .attr("y1", 0)
    .attr("x2", 0)
    .attr("y2", 7)
    .attr("stroke", SECTION.bass.color)
    .attr("stroke-opacity", 0.22)
    .attr("stroke-width", 2);

  // wound strings behind everything
  const [b0, b1] = L.span(SECTION.bass.lo, SECTION.bass.hi);
  g.append("rect").attr("x", b0).attr("y", 0).attr("width", b1 - b0).attr("height", h).attr("fill", `url(#${pid})`);
  g.append("text").attr("class", "lab ink").attr("x", b0 + 4).attr("y", -8).text("Wound strings");

  percentAxis(g, y, w, { ticks: 6 });

  // sections: interval band + estimate line
  const sg = g
    .append("g")
    .selectAll("g")
    .data(secs)
    .join("g")
    .each(function (s) {
      const [x0, x1] = L.span(s.lo_midi, s.hi_midi);
      const sel = d3.select(this);
      const lo = Math.max(feat.domain[0], s.ci_lo);
      const hi = Math.min(feat.domain[1], s.ci_hi);
      sel.append("rect")
        .attr("x", x0 + 1)
        .attr("width", x1 - x0 - 2)
        .attr("y", y(hi))
        .attr("height", Math.max(1, y(lo) - y(hi)))
        .attr("fill", SECTION[s.section].color)
        .attr("fill-opacity", 0.16)
        .attr("rx", 3);
      sel.append("line")
        .attr("x1", x0 + 1)
        .attr("x2", x1 - 1)
        .attr("y1", y(s.value))
        .attr("y2", y(s.value))
        .attr("stroke", SECTION[s.section].color)
        .attr("stroke-width", 3)
        .attr("stroke-linecap", "round");
    });
  hover(
    sg,
    (s) =>
      `<b>${SECTION[s.section].name}</b> ${NOTE(s.lo_midi)}–${NOTE(s.hi_midi)}${s.wound ? ", wound strings" : ""}<br>${feat.label}, ${feat.window}: ${pm(s)}`,
  );

  // keys: faint dots, clipped values as triangles at the edge
  const [d0, d1] = feat.domain;
  const kg = g
    .append("g")
    .selectAll("path")
    .data(keys)
    .join("path")
    .attr("transform", (k) => `translate(${L.center(k.midi)},${y(Math.max(d0, Math.min(d1, k.value)))})`)
    .attr("d", (k) => {
      if (k.value > d1) return d3.symbol(d3.symbolTriangle, 34)();
      if (k.value < d0) return "M0,4L-4.5,-3.5L4.5,-3.5Z";
      return d3.symbol(d3.symbolCircle, narrow ? 22 : 34)();
    })
    .attr("fill", (k) => SECTION[k.section].color)
    .attr("fill-opacity", 0.55)
    .attr("stroke", C.surface)
    .attr("stroke-width", 0.75);
  hover(
    kg,
    (k) =>
      `<b>${NOTE(k.midi)}</b> (${SECTION[k.section].name})<br>${feat.label}: ${signed(k.value)}, 95% CI ${signed(k.ci_lo)} to ${signed(k.ci_hi)}<br>${thousands(k.plays)} notes in the play log`,
  );

  // keyboard and section names
  const kb = g.append("g").attr("transform", `translate(0,${h + 10})`);
  drawKeys(kb, w, keysH);
  for (const s of SECTIONS) {
    const [x0, x1] = L.span(s.lo, s.hi);
    kb.append("text")
      .attr("class", "lab strong")
      .attr("x", (x0 + x1) / 2)
      .attr("y", keysH + 18)
      .attr("text-anchor", "middle")
      .text(s.name);
    kb.append("text")
      .attr("class", "lab")
      .attr("x", (x0 + x1) / 2)
      .attr("y", keysH + 34)
      .attr("text-anchor", "middle")
      .text(narrow ? "" : `${NOTE(s.lo)}–${NOTE(s.hi)}`);
  }
  const missing = 88 - keys.length;
  if (missing) {
    const have = new Set(keys.map((k) => k.midi));
    const gone = d3.range(21, 109).filter((m) => !have.has(m)).map(NOTE);
    g.append("text")
      .attr("class", "lab")
      .attr("x", w)
      .attr("y", -8)
      .attr("text-anchor", "end")
      .text(`Too few sessions to estimate: ${gone.join(", ")}`);
  }
}
