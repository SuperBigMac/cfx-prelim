// The opening keyboard: 88 keys bracketed into the four string sections. It doubles as the
// page's legend for the section colours. Plays one glissando the first time it is drawn.
import { d3, SECTIONS, NOTE, keyLayout, drawKeys } from "../theme.js";

let played = false;

export function render(el, data, fig) {
  const width = Math.max(280, el.clientWidth);
  const narrow = width < 640;
  const keysH = narrow ? 56 : Math.min(150, width * 0.11);
  const top = narrow ? 14 : 58;
  const height = top + keysH + (narrow ? 4 : 2);
  d3.select(el).selectAll("*").remove();
  const svg = d3
    .select(el)
    .append("svg")
    .attr("width", width)
    .attr("height", height)
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("aria-hidden", "true");
  const L = keyLayout(width);

  // section brackets
  const br = svg.append("g");
  for (const s of SECTIONS) {
    const [x0, x1] = L.span(s.lo, s.hi);
    const y = top - 8;
    br.append("path")
      .attr("d", `M${x0 + 2},${y + 5} V${y} H${x1 - 2} V${y + 5}`)
      .attr("fill", "none")
      .attr("stroke", s.color)
      .attr("stroke-width", 3)
      .attr("stroke-linecap", "round")
      .attr("stroke-linejoin", "round");
    if (!narrow) {
      br.append("text")
        .attr("class", "lab strong")
        .attr("x", x0 + 2)
        .attr("y", y - 26)
        .style("font-size", "15px")
        .text(s.wound ? `${s.name}, wound strings` : s.name);
      br.append("text")
        .attr("class", "lab")
        .attr("x", x0 + 2)
        .attr("y", y - 9)
        .style("font-size", "14px")
        .text(`${NOTE(s.lo)}–${NOTE(s.hi)}`);
    }
  }

  const keys = svg.append("g").attr("transform", `translate(0,${top})`);
  drawKeys(keys, width, keysH);

  // On narrow screens the labels move into a list under the keys.
  fig.querySelector(".hero-legend")?.remove();
  if (narrow) {
    const ul = document.createElement("ul");
    ul.className = "legend hero-legend";
    ul.innerHTML = SECTIONS.map(
      (s) =>
        `<li><span class="sw bar" style="background:${s.color}"></span>${s.name}${s.wound ? ", wound" : ""} ${NOTE(s.lo)}–${NOTE(s.hi)}</li>`,
    ).join("");
    el.after(ul);
  }

  if (!played) {
    played = true;
    requestAnimationFrame(() => fig.classList.add("play"));
    setTimeout(() => fig.classList.remove("play"), 2200);
  }
}
