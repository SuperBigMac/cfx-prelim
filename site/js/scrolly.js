// Scroll-driven stories: one pinned graphic per story, changed by the step crossing the reading line.
import { onFirstView } from "./motion.js";

// scene: { title(step) -> string, render(el, data, size), update(step, {animate}) }
export function mountStory(story, scene, data) {
  const area = story.querySelector(".chart-area");
  const title = story.querySelector(".graphic-title");
  const steps = [...story.querySelectorAll(".step")];
  let current = steps[0].dataset.step;
  let seen = false;

  const size = () => ({ width: area.clientWidth, height: area.clientHeight });
  const show = (step, animate) => {
    current = step;
    story.dataset.step = step;
    for (const s of steps) s.classList.toggle("active", s.dataset.step === step);
    if (title) title.textContent = scene.title(step);
    scene.update(step, { animate });
    scene.highlight?.(step, { animate });
  };

  // the title first: its height decides how much room is left for the chart
  if (title) title.textContent = scene.title(current);
  scene.render(area, data, size());
  show(current, false);
  onFirstView(area, () => {
    seen = true;
    scene.intro?.(current);
    scene.highlight?.(current, { animate: true });
  });

  // The reading line sits a little below the middle of the screen.
  const io = new IntersectionObserver(
    (entries) => {
      const hit = entries.filter((e) => e.isIntersecting).map((e) => e.target.dataset.step);
      if (hit.length && hit[hit.length - 1] !== current) show(hit[hit.length - 1], seen);
    },
    { rootMargin: "-62% 0px -37% 0px" },
  );
  steps.forEach((s) => io.observe(s));

  let w = area.clientWidth;
  let h = area.clientHeight;
  let timer;
  new ResizeObserver(() => {
    if (area.clientWidth === w && area.clientHeight === h) return;
    w = area.clientWidth;
    h = area.clientHeight;
    clearTimeout(timer);
    timer = setTimeout(() => {
      scene.render(area, data, size());
      scene.update(current, { animate: false });
      scene.highlight?.(current, { animate: false });
    }, 120);
  }).observe(area);
}
