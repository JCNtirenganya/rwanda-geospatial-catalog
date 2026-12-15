# Rwanda Geospatial Catalog

A self-hosted catalog for Rwanda's government geospatial datasets, built on the National Geospatial Data Standard (NGDS) Edition 1. It needs only Python 3.9 or newer.

- **Discover** the 45 geodata.rw base-map layers by theme, custodian and geometry, with metadata completeness and NGDS checks on every record.
- **Register data.** Signed-in users add a dataset in five steps. The form follows the NGDS mandatory metadata, reads a feature service to fill in what it can, and previews the data on a map. The server enforces the same rules.
- **Map viewer.** Satellite, street and light basemaps, several layers at once, opacity, attribute popups and GeoJSON download.
- **Export** ISO 19139 (ISO 19115) XML for every record.

## Try the demo

The `docs/` folder is a demo that runs entirely in the browser. Accounts and records are simulated and stay in your browser. Feature services are read live, so a layer draws only when its server allows requests from the demo page. GitHub Pages is enabled from branch `main`, folder `/docs`, so the demo is served at <https://jcntirenganya.github.io/rwanda-geospatial-catalog/>.

## Run the real app

    python3 server.py create-admin           # once: first administrator
    python3 server.py --host 0.0.0.0 --port 8000

Open http://localhost:8000. The 45 layers load into `rwanda_geospatial_catalog.db` on first start. Back that file up.

To try it without installing anything, open this repo in a GitHub Codespace, run the two commands above, and open the forwarded port.

### Feature services

ArcGIS FeatureServer or MapServer layers (`.../FeatureServer/0`), OGC WFS addresses that include `typeNames=`, and GeoJSON addresses. The server reads them, so geodata.rw needs no CORS change. Services on private networks are refused unless listed:

    RWANDA_CATALOG_ALLOW_HOSTS=geodata.rw,gis.internal.example python3 server.py

### Accounts and permissions

People request an account on the Sign in page and an administrator approves it. Users edit records they registered or that their institution looks after. Only administrators confirm custodians. The 45 original layers cannot be deleted.

### Putting it online

Run it behind HTTPS (nginx, Caddy or your institution's proxy) and set `RWANDA_CATALOG_SECURE_COOKIE=1`. Sign-in is rate limited, passwords are salted PBKDF2 hashes, and every change needs a per-session token.

## Layout

- `server.py` accounts, records, validation, the feature service reader
- `static/` the interface. `standards.js` holds the NGDS checks and XML export. `vendor/` holds Leaflet, the fonts and the dataset thumbnails, so the page loads no scripts or fonts from other sites.
- `tools/build_thumbs.py` refreshes `static/vendor/thumbs/` from sampled features in the geodata.rw services. Run it before `tools/build_pages.py`.
- `demo/` and `tools/build_pages.py` build `docs/` from `static/`. After changing `static/`, run `python3 tools/build_pages.py`.

Leaflet is BSD-2-Clause licensed. The fonts (Bricolage Grotesque, Figtree) are under the SIL Open Font License. Their licence files are in `static/vendor/`. This repository has no licence of its own yet, so choose one before inviting contributions.
