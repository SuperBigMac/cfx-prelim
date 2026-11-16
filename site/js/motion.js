// Motion helpers. Every animation goes through dur(), so reduced motion turns it all off.
import { d3 } from "./theme.js";

const query = window.matchMedia("(prefers-reduced-motion: reduce)");
export const reduced = () => query.matches;
export const dur = (ms) => (reduced() ? 0 : ms);

// Hide a freshly drawn chart's marks and return play(), which draws them in:
// dots grow left to right, solid lines draw along their length, bars grow, other marks fade in.
export function prepareDrawIn(svg) {
  if (reduced()) return () => {};
  const circles = svg.selectAll("circle").filter(function () {
    return !this.closest(".axis");
  });
  const lines = svg.selectAll("path").filter(function () {
    return !this.closest(".axis") && this.getAttribute("fill") === "none" && !this.getAttribute("stroke-dasharray");
  });
  const dotted = svg.selectAll("path").filter(function () {
    return !this.closest(".axis") && this.getAttribute("fill") === "none" && this.getAttribute("stroke-dasharray");
  });
  const symbols = svg.selectAll("path").filter(function () {
    return !this.closest(".axis") && this.getAttribute("fill") !== "none" && this.getAttribute("fill");
  });
  const bars = svg.selectAll("rect[data-bar]");

  circles.each(function () {
    this.dataset.r = this.getAttribute("r");
    this.setAttribute("r", 0);
  });
  lines.each(function () {
    const n = this.getTotalLength();
    this.dataset.len = n;
    this.setAttribute("stroke-dasharray", `${n} ${n}`);
    this.setAttribute("stroke-dashoffset", n);
  });
  dotted.attr("opacity", 0);
  symbols.attr("opacity", 0);
  bars.each(function () {
    this.dataset.w = this.getAttribute("width");
    this.setAttribute("width", 0);
  });

  let played = false;
  return function play() {
    if (played) return;
    played = true;
    const xs = circles.nodes().map((n) => +n.getAttribute("cx") || 0);
    const x0 = d3.min(xs) || 0;
    const span = (d3.max(xs) || 1) - x0 || 1;
    circles
      .transition()
      .delay(function () {
        return 120 + (((+this.getAttribute("cx") || 0) - x0) / span) * 700;
      })
      .duration(380)
      .ease(d3.easeBackOut.overshoot(1.6))
      .attr("r", function () {
        return this.dataset.r;
      });
    lines
      .transition()
      .delay(150)
      .duration(1100)
      .ease(d3.easeCubicInOut)
      .attr("stroke-dashoffset", 0)
      .on("end", function () {
        this.removeAttribute("stroke-dasharray");
        this.removeAttribute("stroke-dashoffset");
      });
    dotted.transition().delay(1000).duration(500).attr("opacity", 1);
    symbols
      .transition()
      .delay((d, i) => 100 + i * 6)
      .duration(400)
      .attr("opacity", 1);
    bars
      .transition()
      .delay((d, i) => 150 + i * 120)
      .duration(700)
      .ease(d3.easeCubicOut)
      .attr("width", function () {
        return this.dataset.w;
      });
  };
}

// Run fn once, the first time el is at least a third visible.
export function onFirstView(el, fn) {
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        fn();
      }
    },
    { threshold: 0.33 },
  );
  io.observe(el);
}
