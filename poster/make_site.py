#!/usr/bin/env python
"""Make the screen view of the print poster (poster/index.html).

Usage: python poster/make_site.py  (stdlib only; run after build_poster.py)

The website itself is index.html at the repo root; this page is the Nov 6 poster.

The poster is laid out at its print size (2304 x 3456 px). On screen this page scales
it down to fit the window width, never up, and adds a link to the PDF in a strip above it.
"""

from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "cfx_poster.html"
OUT = HERE / "index.html"
WIDTH = 2304

HEAD = """<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Preliminary findings from a longitudinal study of a new Yamaha CFX concert grand.">
<style>
@media screen {
  html { width: auto; height: auto; overflow-x: hidden; overflow-y: auto; background: #E9ECEF }
  body { position: relative; overflow: visible; margin: 0 auto; box-shadow: 0 2px 24px rgba(23, 33, 43, .18) }
}
@media print { .pdf-link { display: none } }
.pdf-link { position: absolute; top: -46px; right: 0; z-index: 10; padding: 8px 14px; border-radius: 6px;
  background: #1F5F99; color: #fff; font: 600 15px/1.2 'Source Sans 3', 'Liberation Sans', sans-serif;
  text-decoration: none; box-shadow: 0 1px 6px rgba(0, 0, 0, .25) }
.pdf-link:hover, .pdf-link:focus-visible { background: #17212B }
</style>
"""

BODY = """<a class="pdf-link" href="CFX_poster_24x36.pdf">Download PDF</a>
<script>
(function () {
  var link = document.querySelector('.pdf-link');
  function fit() {
    var z = Math.min(1, document.documentElement.clientWidth / WIDTH_PX);
    document.body.style.zoom = z;
    link.style.zoom = 1 / z;
    document.body.style.marginTop = 56 / z + 'px';
    document.body.style.marginBottom = 24 / z + 'px';
  }
  fit();
  window.addEventListener('resize', fit);
})();
</script>
""".replace("WIDTH_PX", str(WIDTH))


def main() -> None:
    html = SRC.read_text(encoding="utf-8")
    assert html.count("</head>") == 1 and html.count("</body>") == 1
    html = html.replace("</head>", HEAD + "</head>", 1)
    html = html.replace("</body>", BODY + "</body>", 1)
    OUT.write_text(html, encoding="utf-8")
    print(f"wrote {OUT} {len(html) // 1024} KB")


if __name__ == "__main__":
    main()
