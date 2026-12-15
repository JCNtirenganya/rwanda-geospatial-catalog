#!/usr/bin/env python3
"""Builds static/vendor/thumbs/*.svg from live geodata.rw feature services.
Run from the repo root: python3 tools/build_thumbs.py
Layers that cannot be read are skipped; the app keeps its generated glyph as a fallback.
"""
import json
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://geodata.rw/server/rest/services/basemap/"
OUT = ROOT / "static" / "vendor" / "thumbs"
LIMIT = 60
W, H, PAD = 280, 96, 9
MAX_SHAPES = 60
MAX_POINTS = 16
MAX_BOX_POINTS = 4000
COLORS = {"1": "#5B5FC7", "2": "#8A6D3B", "3": "#3D7EA6", "4": "#C2417A",
          "5": "#0081C6", "6": "#D9730D", "7": "#7A4FB5", "8": "#C8472F",
          "9": "#2F8F4E", "10": "#8B8B1F", "11": "#9C5B34", "12": "#6B7280",
          "13": "#0E8C86", "14": "#1F7A4D", "X": "#64748B"}


def positions(geom, cap=MAX_BOX_POINTS):
    out = []

    def walk(x):
        if len(out) >= cap:
            return
        if isinstance(x, list) and x and isinstance(x[0], (int, float)):
            if len(x) >= 2 and all(isinstance(v, (int, float)) for v in x[:2]):
                out.append(x)
        elif isinstance(x, list):
            for y in x:
                walk(y)
                if len(out) >= cap:
                    return

    if not isinstance(geom, dict):
        return out
    if geom.get("type") == "GeometryCollection":
        for g in geom.get("geometries", []):
            walk(g.get("coordinates"))
    else:
        walk(geom.get("coordinates"))
    return out


def thin(ring, n=MAX_POINTS):
    if len(ring) <= n or n < 2:
        return ring
    step = (len(ring) - 1) / (n - 1)
    return [ring[min(len(ring) - 1, round(i * step))] for i in range(n)]


def shapes(geom, kind, cap=MAX_SHAPES):
    out = []

    def walk(x):
        if len(out) >= cap:
            return
        if isinstance(x, list) and x and isinstance(x[0], list):
            out.append(x)
        elif isinstance(x, list):
            for y in x:
                walk(y)

    c = geom.get("coordinates")
    if kind == "ring":
        if geom.get("type") == "Polygon":
            out = [r for r in c if isinstance(r, list)][:cap] if isinstance(c, list) else []
        elif geom.get("type") == "MultiPolygon":
            for poly in c if isinstance(c, list) else []:
                for ring in poly if isinstance(poly, list) else []:
                    if isinstance(ring, list):
                        out.append(ring)
                    if len(out) >= cap:
                        return out
    elif kind == "line":
        if geom.get("type") == "LineString":
            out = [c] if isinstance(c, list) else []
        elif geom.get("type") == "MultiLineString":
            for line in c if isinstance(c, list) else []:
                if isinstance(line, list):
                    out.append(line)
                if len(out) >= cap:
                    return out
    return out


def fetch(rec):
    q = urllib.parse.urlencode({"where": "1=1", "outFields": "*", "outSR": 4326,
                                "f": "geojson", "resultRecordCount": LIMIT})
    url = f"{BASE}{rec['s']}/FeatureServer/{rec['l']}/query?{q}"
    req = urllib.request.Request(url, headers={"User-Agent": "rwanda-geospatial-catalog-thumb-builder/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.load(r)
    if data.get("error") or not isinstance(data.get("features"), list):
        raise ValueError("No features returned")
    return [f.get("geometry") for f in data["features"] if f.get("geometry")][:LIMIT]


def svg(rec, geoms, color):
    pts = [p for g in geoms for p in positions(g)]
    if not pts:
        raise ValueError("Empty geometry")
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    w, e, s, n = min(xs), max(xs), min(ys), max(ys)
    dx, dy = max(e - w, 1e-7), max(n - s, 1e-7)
    scale = min((W - 2 * PAD) / dx, (H - 2 * PAD) / dy)
    cx, cy = (w + e) / 2, (s + n) / 2

    def fmt(p):
        x = W / 2 + (p[0] - cx) * scale
        y = H / 2 - (p[1] - cy) * scale
        return f"{x:.1f},{y:.1f}"

    body, drawn = [], 0
    for g in geoms:
        if drawn >= MAX_SHAPES:
            break
        rr = shapes(g, "ring", MAX_SHAPES - drawn)
        for r in rr:
            if len(r) > 1:
                d = "M" + " L".join(fmt(p) for p in thin(r)) + " Z"
                body.append(f'<path d="{d}" fill="{color}" fill-opacity=".24" fill-rule="evenodd" '
                            f'stroke="{color}" stroke-opacity=".75" stroke-width="1.1"/>')
                drawn += 1
        for line in shapes(g, "line", MAX_SHAPES - drawn):
            if len(line) > 1:
                d = "M" + " L".join(fmt(p) for p in thin(line))
                body.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-opacity=".8" '
                            f'stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>')
                drawn += 1
        if g.get("type") in ("Point", "MultiPoint"):
            for p in thin(positions(g, 160), 120):
                x = W / 2 + (p[0] - cx) * scale
                y = H / 2 - (p[1] - cy) * scale
                body.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.1" fill="{color}" fill-opacity=".85"/>')

    title = str(rec.get("t", "Dataset")).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img">'
            f'<title>{title}</title><rect width="{W}" height="{H}" fill="#fff"/>'
            f'<rect width="{W}" height="{H}" fill="{color}" opacity=".07"/>'
            + "".join(body) + "</svg>\n")


def build(rec):
    geoms = fetch(rec)
    color = COLORS.get(str(rec.get("h")), COLORS["X"])
    return rec["i"], svg(rec, geoms, color)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    recs = json.loads((ROOT / "seed.json").read_text())
    made, skipped = [], []
    with ThreadPoolExecutor(max_workers=8) as pool:
        jobs = {pool.submit(build, r): r for r in recs}
        for job in as_completed(jobs):
            r = jobs[job]
            try:
                name, data = job.result()
                (OUT / f"{name}.svg").write_text(data, encoding="utf-8")
                made.append(r["t"])
            except Exception as e:
                skipped.append(f"{r['t']}: {e}")
    print(f"Built {len(made)} thumbnails in {OUT}")
    if skipped:
        print("Skipped:")
        for line in skipped:
            print(" -", line)


if __name__ == "__main__":
    main()
