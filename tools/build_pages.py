#!/usr/bin/env python3
"""Builds docs/ (the GitHub Pages demo) from static/ and demo/. Run from the repo root: python3 tools/build_pages.py"""
import json, shutil
from pathlib import Path
root = Path(__file__).resolve().parent.parent
docs = root / "docs"
if docs.exists():
    shutil.rmtree(docs)
shutil.copytree(root / "static", docs)
for f in ("demo-api.js", "demo.css", "demo-banner.js"):
    shutil.copy(root / "demo" / f, docs / f)
seed = json.loads((root / "seed.json").read_text())
(docs / "seed-data.js").write_text("window.SEED=" + json.dumps(seed, separators=(",", ":")) + ";\n")
banner = ('<div id="demo"><p><b>Demo.</b> Accounts and records are simulated and stay in this browser. Sign in as '
          '<code>admin@demo.rw</code> (administrator) or <code>rwb@demo.rw</code> (contributor) with password '
          '<code>demo-pass-1234</code>. Layers are read live from their feature services. If a layer does not draw, '
          'its server does not allow requests from this page. The installed app reads services on the server and does not have that limit.</p>'
          '<span class="chips"><button id="dr">Reset demo</button><button class="x" id="dx" aria-label="Hide this note">×</button></span></div>\n')
html = (docs / "index.html").read_text()
def sub(a, b):
    global html
    assert a in html, a
    html = html.replace(a, b, 1)
sub('<link rel="stylesheet" href="app.css">', '<link rel="stylesheet" href="app.css">\n<link rel="stylesheet" href="demo.css">')
sub('<a class="skip"', banner + '<a class="skip"')
sub('<script src="app.js"></script>', '<script src="seed-data.js"></script>\n<script src="demo-api.js"></script>\n<script src="app.js"></script>\n<script src="demo-banner.js"></script>')
sub("<title>National Geospatial Metadata Catalog</title>", "<title>National Geospatial Metadata Catalog (demo)</title>")
(docs / "index.html").write_text(html)
(docs / ".nojekyll").write_text("")
print("Built", docs)
