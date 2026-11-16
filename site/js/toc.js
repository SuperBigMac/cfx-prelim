// Contents bar: marks the section being read and shows how far through the page the reader is.
export function mountToc() {
  const nav = document.querySelector(".toc");
  if (!nav) return;
  const links = new Map([...nav.querySelectorAll("a")].map((a) => [a.getAttribute("href").slice(1), a]));
  const bar = nav.querySelector(".toc-progress span");
  const strip = nav.querySelector(".toc-inner");

  const mark = (id) => {
    for (const [key, a] of links) a.setAttribute("aria-current", String(key === id));
    const a = links.get(id);
    if (a && strip.scrollWidth > strip.clientWidth) {
      strip.scrollTo({ left: a.offsetLeft - 16, behavior: "smooth" });
    }
  };
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) mark(e.target.id);
    },
    { rootMargin: "-40% 0px -59% 0px" },
  );
  for (const id of links.keys()) {
    const s = document.getElementById(id);
    if (s) io.observe(s);
  }

  let ticking = false;
  const progress = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.width = `${max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0}%`;
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(progress);
      }
    },
    { passive: true },
  );
  progress();
}
