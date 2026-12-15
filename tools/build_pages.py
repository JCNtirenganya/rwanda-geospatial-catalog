#!/usr/bin/env python3
"""Builds docs/ (the GitHub Pages demo) from static/ and demo/. Run from the repo root: python3 tools/build_pages.py"""
import json, shutil
from pathlib import Path
root = Path(__file__).resolve().parent.parent
docs = root / "docs"
if docs.exists():
    shutil.rmtree(docs)
shutil.copytree(root / "static", docs)
for f in ("demo-api.js", "demo-banner.js"):
    shutil.copy(root / "demo" / f, docs / f)
seed = json.loads((root / "seed.json").read_text())
(docs / "seed-data.js").write_text("window.SEED=" + json.dumps(seed, separators=(",", ":")) + ";\n")
html = (docs / "index.html").read_text()
def sub(a, b):
    global html
    assert a in html, a
    html = html.replace(a, b, 1)
sub('<script src="app.js"></script>', '<script src="seed-data.js"></script>\n<script src="demo-api.js"></script>\n<script src="app.js"></script>\n<script src="demo-banner.js"></script>')
sub("<title>National Geospatial Metadata Catalog</title>", "<title>National Geospatial Metadata Catalog (demo)</title>")
(docs / "index.html").write_text(html)
(docs / ".nojekyll").write_text("")
print("Built", docs)
