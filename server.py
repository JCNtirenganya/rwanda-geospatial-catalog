#!/usr/bin/env python3
"""Rwanda Geospatial Catalog: self-hosted server. Python 3.9+, no extra packages."""
import argparse, base64, getpass, hashlib, hmac, http.client, ipaddress, json, mimetypes, os, re, secrets
import socket, sqlite3, ssl, sys, threading, time, urllib.parse, uuid
from datetime import date, datetime, timezone
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
DB = Path(os.environ.get("RWANDA_CATALOG_DB", ROOT / "rwanda_geospatial_catalog.db"))
SECURE_COOKIE = os.environ.get("RWANDA_CATALOG_SECURE_COOKIE") == "1"
# Hosts that may resolve to private addresses (for example an internal ArcGIS server).
ALLOW_HOSTS = {h.strip().lower() for h in os.environ.get("RWANDA_CATALOG_ALLOW_HOSTS", "geodata.rw").split(",") if h.strip()}
BASE = "https://geodata.rw/server/rest/services/basemap/"
SESSION_SECONDS = 8 * 3600
MAX_BYTES = 40 * 1024 * 1024
MAX_FEATURES = 5000

INSTITUTIONS = ["NLA", "RSA", "NISR", "MINALOC", "RWB", "WASAC", "RTDA", "REG", "MININFRA", "RHA", "RAB",
                "MINAGRI", "MoE", "REMA", "RFA", "RMB", "CoK", "Emergency Management Ministry"]
CRS = ["TM Rwanda (national CRS, ITRF 2005)", "EPSG:3857 Web Mercator", "EPSG:4326 WGS 84",
       "Other (needs NLA authorisation)"]
THEMES = [str(i) for i in range(1, 15)]
UPD = ["continual", "daily", "weekly", "monthly", "quarterly", "biannually", "annually", "asNeeded", "notPlanned"]
ACCESS = ["Open", "Restricted", "Internal"]
META_KEYS = ["abs", "pur", "kw", "cust", "off", "crs", "tf", "ext", "lang", "dt", "upd", "q1", "q2", "q3", "q4",
             "q5", "acc", "pa", "lim", "lin", "qr", "dps", "ogc", "scrs", "fc", "gt"]
REQUIRED = {"abs": "Abstract", "pur": "Purpose", "kw": "Keywords", "cust": "Custodian institution",
            "off": "Contact information", "ext": "Geographic extent", "crs": "Stored CRS", "lang": "Dataset language",
            "dt": "Date of last revision", "upd": "Update cycle", "lin": "Lineage", "acc": "Usage constraints"}


class Err(Exception):
    def __init__(self, status, message, fields=None):
        super().__init__(message)
        self.status, self.message, self.fields = status, message, fields


# ---------- database ----------
def db():
    c = sqlite3.connect(DB, timeout=15)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def init_db():
    with db() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
          institution TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL, pw TEXT NOT NULL, created TEXT);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id)
          ON DELETE CASCADE, csrf TEXT NOT NULL, expires REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS datasets(id TEXT PRIMARY KEY, n INTEGER, title TEXT NOT NULL, service_name TEXT,
          geometry TEXT, theme TEXT, proposed_cust TEXT, priority INTEGER DEFAULT 0, url TEXT, kind TEXT, meta TEXT,
          seeded INTEGER DEFAULT 0, owner_id INTEGER, version INTEGER DEFAULT 1, created TEXT, updated TEXT);
        CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, at TEXT, who TEXT, action TEXT, dataset_id TEXT,
          title TEXT);
        """)
        if not c.execute("SELECT 1 FROM datasets LIMIT 1").fetchone():
            for r in json.loads((ROOT / "seed.json").read_text()):
                c.execute("INSERT INTO datasets VALUES(?,?,?,?,?,?,?,?,?,?,?,1,NULL,1,?,?)",
                          (r["i"], r["n"], r["t"], r["s"], r["g"], r["h"], r["c"], r["p"],
                           f"{BASE}{r['s']}/FeatureServer/{r['l']}", "arcgis", "{}", now(), now()))


def hash_pw(pw, salt=None):
    salt = salt or secrets.token_bytes(16)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 310_000)
    return base64.b64encode(salt).decode() + "$" + base64.b64encode(h).decode()


def check_pw(pw, stored):
    salt = base64.b64decode(stored.split("$")[0])
    return hmac.compare_digest(hash_pw(pw, salt), stored)


def create_user(c, email, name, institution, pw, role="contributor", status="pending"):
    email = email.strip().lower()
    f = {}
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 200:
        f["email"] = "Enter a valid email address."
    if not 2 <= len(name.strip()) <= 100:
        f["name"] = "Enter your full name."
    if institution not in INSTITUTIONS + ["Other"]:
        f["institution"] = "Choose your institution."
    if not 10 <= len(pw) <= 200:
        f["password"] = "Use at least 10 characters."
    if not f and c.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
        f["email"] = "An account with this email already exists."
    if f:
        raise Err(422, "Check the highlighted fields.", f)
    c.execute("INSERT INTO users(email,name,institution,role,status,pw,created) VALUES(?,?,?,?,?,?,?)",
              (email, name.strip(), institution, role, status, hash_pw(pw), now()))


# ---------- records ----------
def kind_of(u):
    if re.search(r"/(FeatureServer|MapServer)(/\d+)?/?(\?|$)", u, re.I):
        return "arcgis"
    if re.search(r"[?&]service=wfs", u, re.I) or re.search(r"/wfs/?(\?|$)", u, re.I):
        return "wfs"
    return "geojson"


def is_http(u):
    p = urllib.parse.urlsplit(u)
    return p.scheme in ("http", "https") and bool(p.hostname) and not p.username


def can_edit(u, d):
    return bool(u) and (u["role"] == "admin" or d["owner_id"] == u["id"]
                        or u["institution"] == (json.loads(d["meta"]).get("cust") or d["proposed_cust"]))


def public(d, u):
    meta = json.loads(d["meta"])
    return {"i": d["id"], "n": d["n"], "t": d["title"], "s": d["service_name"], "g": d["geometry"], "h": d["theme"],
            "c": d["proposed_cust"], "p": d["priority"], "url": d["url"] or "", "kind": d["kind"], "meta": meta,
            "version": d["version"], "seeded": bool(d["seeded"]), "updated": d["updated"],
            "canEdit": can_edit(u, d),
            "canDelete": bool(u) and not d["seeded"] and (u["role"] == "admin" or d["owner_id"] == u["id"])}


def validate(body, strict, old_meta, user):
    """Returns (columns, meta). strict = every mandatory element must be present."""
    f, meta = {}, {}
    src = body.get("meta") or {}
    if not isinstance(src, dict):
        raise Err(400, "Bad request.")
    for k in META_KEYS:
        v = src.get(k)
        if v not in (None, ""):
            v = str(v).strip()
            if len(v) > 5000:
                f[k] = "This is too long (5,000 characters at most)."
            meta[k] = v
    title = str(body.get("t") or "").strip()
    theme, geom, link = str(body.get("h") or ""), str(body.get("g") or ""), str(body.get("url") or "").strip()
    if not 3 <= len(title) <= 200:
        f["t"] = "Give the dataset a title of 3 to 200 characters."
    if theme not in THEMES and not (theme == "X" and not strict):
        f["h"] = "Choose one of the 14 national data themes."
    if geom not in ("P", "L", "A"):
        f["g"] = "Choose point, line or polygon."
    if link and (not is_http(link) or len(link) > 1000):
        f["url"] = "Use a full http or https address without a user name."
    if strict:
        for k, label in REQUIRED.items():
            if not meta.get(k):
                f.setdefault(k, f"{label} is required.")
        if meta.get("abs") and len(meta["abs"]) < 30:
            f["abs"] = "Describe the dataset in at least 30 characters."
    checks = {"cust": INSTITUTIONS, "crs": CRS, "lang": ["English", "Kinyarwanda", "French"], "upd": UPD, "acc": ACCESS}
    for k, allowed in checks.items():
        if meta.get(k) and meta[k] not in allowed:
            f[k] = "Choose a value from the list."
    if meta.get("off") and not re.search(r"[^@\s]+@[^@\s]+\.[^@\s]+", meta["off"]):
        f["off"] = "Include a contact email address."
    if meta.get("ext"):
        try:
            w, s, e, n = [float(x) for x in meta["ext"].split(",")]
            assert -180 <= w < e <= 180 and -90 <= s < n <= 90
        except Exception:
            f["ext"] = "Use west,south,east,north in degrees, for example 28.86,-2.84,30.90,-1.05."
    if meta.get("dt"):
        try:
            assert date.fromisoformat(meta["dt"]) <= date.today()
        except Exception:
            f["dt"] = "Enter a date that is not in the future."
    scores = []
    for k in ("q1", "q2", "q3", "q4", "q5"):
        if k in meta:
            try:
                x = float(meta[k])
                assert 0 <= x <= 100
                scores.append(x)
            except Exception:
                f[k] = "Enter a score from 0 to 100."
    for k in ("qr", "dps"):
        if meta.get(k) and not is_http(meta[k]):
            f[k] = "Use a full http or https link."
    if meta.get("ogc") and not all(is_http(x.strip()) for x in meta["ogc"].splitlines() if x.strip()):
        f["ogc"] = "Put one full http or https link on each line."
    if f:
        raise Err(422, "Some fields need attention.", f)
    if scores:
        meta["q"], meta["qn"] = int(sum(scores) / len(scores) + 0.5), len(scores)
    # Only an administrator confirms custodianship. A change of custodian clears it.
    cc = int(bool(old_meta.get("cc")) and old_meta.get("cust") == meta.get("cust"))
    if user["role"] == "admin":
        cc = int(str(src.get("cc", "")) in ("1", "True", "true"))
    meta["cc"] = cc
    slug = re.sub(r"[^A-Za-z0-9]+", "_", title).strip("_")[:80] or "Dataset"
    if not slug[0].isalpha():
        slug = "D_" + slug
    return {"title": title, "theme": theme, "geometry": geom, "url": link, "kind": kind_of(link) if link else "",
            "slug": slug}, meta


# ---------- reading remote services (guarded against server-side request forgery) ----------
def safe_address(host, port):
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError:
        raise Err(502, f"The server name {host} could not be found.")
    if host.lower() not in ALLOW_HOSTS:
        for i in infos:
            ip = ipaddress.ip_address(i[4][0].split("%")[0])
            if not ip.is_global or ip.is_multicast:
                raise Err(400, f"{host} is on a private network. Ask the administrator to add it to RWANDA_CATALOG_ALLOW_HOSTS.")
    return infos[0][4][0]


class PinnedHTTP(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.create_connection((safe_address(self.host, self.port), self.port), self.timeout)


class PinnedHTTPS(http.client.HTTPSConnection):
    def connect(self):
        raw = socket.create_connection((safe_address(self.host, self.port), self.port), self.timeout)
        self.sock = ssl.create_default_context().wrap_socket(raw, server_hostname=self.host)


def fetch_json(u, hops=0):
    if not is_http(u):
        raise Err(400, "Use a full http or https address.")
    p = urllib.parse.urlsplit(u)
    conn = (PinnedHTTPS if p.scheme == "https" else PinnedHTTP)(p.hostname, p.port, timeout=25)
    try:
        path = urllib.parse.quote(p.path or "/", safe="/%:@!$&'()*+,;=-._~")
        if p.query:
            path += "?" + urllib.parse.quote(p.query, safe="=&%:/,+*()'!;@?$-._~")
        conn.request("GET", path, headers={"User-Agent": "RwandaGeospatialCatalog/2.0", "Accept": "application/json"})
        r = conn.getresponse()
        if r.status in (301, 302, 303, 307, 308) and hops < 3:
            return fetch_json(urllib.parse.urljoin(u, r.headers.get("Location", "")), hops + 1)
        if r.status != 200:
            raise Err(502, f"The service answered with HTTP {r.status}.")
        raw = r.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise Err(502, "The service response is too large to preview.")
        j = json.loads(raw)
    except Err:
        raise
    except json.JSONDecodeError:
        raise Err(502, "The service did not return JSON. Check that this is a feature service address.")
    except (OSError, http.client.HTTPException, ValueError) as e:
        raise Err(502, f"Could not reach the service ({e.__class__.__name__}).")
    finally:
        conn.close()
    if not isinstance(j, dict):
        raise Err(502, "The service returned an unexpected response.")
    if j.get("error"):
        msg = j["error"].get("message") if isinstance(j["error"], dict) else j["error"]
        raise Err(502, f"The service reported an error: {msg}")
    return j


def with_query(u, **kw):
    p = urllib.parse.urlsplit(u)
    q = dict(urllib.parse.parse_qsl(p.query))
    drop = {k.lower() for k in kw}
    q = {k: v for k, v in q.items() if k.lower() not in drop}
    q.update(kw)
    return urllib.parse.urlunsplit((p.scheme, p.netloc, p.path, urllib.parse.urlencode(q), ""))


def arcgis_layer(u):
    base = u.split("?")[0].rstrip("/")
    if re.search(r"(FeatureServer|MapServer)$", base, re.I):
        raise Err(400, "Add the layer number to the address, for example .../FeatureServer/0.")
    return base


def read_features(u, kind, limit=MAX_FEATURES):
    out, truncated = [], False
    if kind == "arcgis":
        base, off = arcgis_layer(u), 0
        while True:
            j = fetch_json(base + "/query?" + urllib.parse.urlencode(
                {"where": "1=1", "outFields": "*", "outSR": 4326, "f": "geojson", "resultOffset": off,
                 "resultRecordCount": min(1000, limit)}))
            page = j.get("features") or []
            out += page
            off += len(page)
            more = j.get("exceededTransferLimit") or (j.get("properties") or {}).get("exceededTransferLimit")
            if not page or (not more and len(page) < min(1000, limit)):
                break
            if len(out) >= limit:
                truncated = True
                break
    else:
        if kind == "wfs":
            if not re.search(r"[?&]typenames?=", u, re.I):
                raise Err(400, "Add the layer to the WFS address, for example ?service=WFS&typeNames=workspace:layer.")
            u = with_query(u, service="WFS", version="2.0.0", request="GetFeature", outputFormat="application/json",
                           srsName="EPSG:4326", count=str(limit))
        j = fetch_json(u)
        if not isinstance(j.get("features"), list):
            raise Err(502, "The address did not return GeoJSON features.")
        out = j["features"]
        truncated = len(out) >= limit
    return out[:limit], truncated


def bbox(features):
    xs, ys = [], []

    def walk(c):
        if isinstance(c, list) and c:
            if isinstance(c[0], (int, float)) and len(c) > 1:
                xs.append(c[0])
                ys.append(c[1])
            else:
                for x in c:
                    walk(x)
    for ft in features:
        walk(((ft or {}).get("geometry") or {}).get("coordinates"))
    if not xs or not (-180 <= min(xs) and max(xs) <= 180 and -90 <= min(ys) and max(ys) <= 90):
        return ""
    pad = lambda a, b: (a, b) if b > a else (a - 0.001, b + 0.001)
    (w, e), (s, n) = pad(min(xs), max(xs)), pad(min(ys), max(ys))
    return ",".join(str(round(v, 4)) for v in (w, s, e, n))


def inspect(u):
    kind, found = kind_of(u), {}
    gmap = {"Point": "P", "Multipoint": "P", "Polyline": "L", "Polygon": "A"}
    if kind == "arcgis":
        base = arcgis_layer(u)
        j = fetch_json(base + "?f=pjson")
        sr = (j.get("extent") or {}).get("spatialReference") or j.get("spatialReference") or {}
        w = sr.get("latestWkid") or sr.get("wkid")
        found["t"] = str(j.get("name") or "").replace("_", " ")
        found["abs"] = re.sub(r"<[^>]*>", "", j.get("description") or "").strip()
        found["g"] = gmap.get(str(j.get("geometryType") or "").replace("esriGeometry", ""), "")
        if w:
            found["scrs"] = {102100: CRS[1], 3857: CRS[1], 4326: CRS[2]}.get(w, f"EPSG:{w}")
        ms = (j.get("editingInfo") or {}).get("lastEditDate")
        if ms:
            found["dt"] = datetime.fromtimestamp(ms / 1000, timezone.utc).date().isoformat()
    features, truncated = read_features(u, kind, 2000)
    if not found.get("g") and features:
        t = str((features[0].get("geometry") or {}).get("type", ""))
        found["g"] = "P" if "Point" in t else "L" if "Line" in t else "A" if "Polygon" in t else ""
    found["ext"] = bbox(features)
    found["fc"] = str(len(features)) + ("+" if truncated else "")
    return {"kind": kind, "found": found, "features": features, "truncated": truncated}


CACHE, CACHE_LOCK = {}, threading.Lock()


def cached_features(u, kind):
    with CACHE_LOCK:
        hit = CACHE.get(u)
    if hit and time.time() - hit[0] < 300:
        return hit[1]
    features, truncated = read_features(u, kind)
    res = {"type": "FeatureCollection", "features": features, "truncated": truncated}
    with CACHE_LOCK:
        if len(CACHE) >= 40:
            CACHE.pop(min(CACHE, key=lambda k: CACHE[k][0]))
        CACHE[u] = (time.time(), res)
    return res


# ---------- HTTP ----------
FAILS = {}
CSP = ("default-src 'self'; img-src 'self' data: blob: https://server.arcgisonline.com https://*.tile.openstreetmap.org "
       "https://*.basemaps.cartocdn.com; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; "
       "frame-ancestors 'none'; base-uri 'none'; form-action 'self'")


class Handler(BaseHTTPRequestHandler):
    server_version = "Rwanda Geospatial Catalog"
    sys_version = ""

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))

    def send(self, status, body, ctype="application/json", headers=()):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        for k, v in [("Content-Type", ctype), ("Content-Length", str(len(body))), ("Content-Security-Policy", CSP),
                     ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "strict-origin-when-cross-origin"),
                     *headers]:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def session(self, c):
        ck = SimpleCookie(self.headers.get("Cookie", ""))
        if "rwanda_catalog" not in ck:
            return None, None
        row = c.execute("SELECT u.*, s.csrf, s.token FROM sessions s JOIN users u ON u.id=s.user_id "
                        "WHERE s.token=? AND s.expires>? AND u.status='active'",
                        (hashlib.sha256(ck["rwanda_catalog"].value.encode()).hexdigest(), time.time())).fetchone()
        return (dict(row), row["csrf"]) if row else (None, None)

    def cookie(self, value, age):
        return ("Set-Cookie", f"rwanda_catalog={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={age}"
                + ("; Secure" if SECURE_COOKIE else ""))

    def body(self):
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            raise Err(415, "Send JSON.")
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 <= n <= 1_000_000:
            raise Err(413, "That request is too large.")
        try:
            j = json.loads(self.rfile.read(n) or b"{}")
            assert isinstance(j, dict)
        except Exception:
            raise Err(400, "Bad request.")
        return j

    def handle_any(self, method):
        try:
            path = urllib.parse.urlsplit(self.path).path
            if path.startswith("/api/"):
                c = db()
                try:
                    with c:
                        self.api(c, method, path[5:].strip("/").split("/"))
                finally:
                    c.close()
            elif method == "GET":
                self.static(path)
            else:
                raise Err(405, "Not allowed.")
        except Err as e:
            self.send(e.status, {"error": e.message, "fields": e.fields})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            sys.stderr.write(f"ERROR {e!r}\n")
            self.send(500, {"error": "Something went wrong on the server. The details are in the server log."})

    def do_GET(self):
        self.handle_any("GET")

    def do_POST(self):
        self.handle_any("POST")

    def do_PUT(self):
        self.handle_any("PUT")

    def do_DELETE(self):
        self.handle_any("DELETE")

    def static(self, path):
        f = (STATIC / urllib.parse.unquote(path).lstrip("/")).resolve()
        if path == "/":
            f = STATIC / "index.html"
        if STATIC not in f.parents or not f.is_file():
            raise Err(404, "Not found.")
        ctype = {".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
                 ".html": "text/html; charset=utf-8", ".woff2": "font/woff2"}.get(f.suffix) \
            or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
        self.send(200, f.read_bytes(), ctype, [("Cache-Control", "no-cache")])

    def api(self, c, method, p):
        user, csrf = self.session(c)

        def need(admin=False):
            if not user:
                raise Err(401, "Sign in to continue.")
            if admin and user["role"] != "admin":
                raise Err(403, "Only an administrator can do this.")

        def log(action, did="", title=""):
            c.execute("INSERT INTO activity(at,who,action,dataset_id,title) VALUES(?,?,?,?,?)",
                      (now(), user["institution"], action, did, title))

        def get(did):
            d = c.execute("SELECT * FROM datasets WHERE id=?", (did,)).fetchone()
            if not d:
                raise Err(404, "That dataset is not in the register.")
            return d

        def me(u, token):
            return {"user": u and {k: u[k] for k in ("id", "name", "email", "institution", "role")}, "csrf": token}

        data = self.body() if method in ("POST", "PUT") else {}
        if method != "GET" and p not in (["login"], ["signup"]):
            need()
            if not hmac.compare_digest(self.headers.get("X-CSRF", ""), csrf):
                raise Err(403, "Your session changed. Reload the page and try again.")

        if method == "GET" and p == ["me"]:
            return self.send(200, me(user, csrf))
        if method == "POST" and p == ["signup"]:
            create_user(c, str(data.get("email", "")), str(data.get("name", "")), str(data.get("institution", "")),
                        str(data.get("password", "")))
            return self.send(201, {"ok": True})
        if method == "POST" and p == ["login"]:
            email, ip = str(data.get("email", "")).strip().lower(), self.client_address[0]
            key = (ip, email)
            recent = [t for t in FAILS.get(key, []) if time.time() - t < 900]
            if len(recent) >= 8:
                raise Err(429, "Too many attempts. Wait 15 minutes and try again.")
            u = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
            if not u or not check_pw(str(data.get("password", ""))[:200], u["pw"]):
                FAILS[key] = recent + [time.time()]
                raise Err(401, "That email and password do not match.")
            if u["status"] != "active":
                raise Err(403, "Your account is waiting for an administrator to approve it." if u["status"] == "pending"
                          else "This account is disabled.")
            FAILS.pop(key, None)
            token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
            c.execute("DELETE FROM sessions WHERE expires<?", (time.time(),))
            c.execute("INSERT INTO sessions VALUES(?,?,?,?)", (hashlib.sha256(token.encode()).hexdigest(), u["id"],
                                                             csrf, time.time() + SESSION_SECONDS))
            return self.send(200, me(dict(u), csrf), headers=[self.cookie(token, SESSION_SECONDS)])
        if method == "POST" and p == ["logout"]:
            c.execute("DELETE FROM sessions WHERE token=?", (user["token"],))
            return self.send(200, {"ok": True}, headers=[self.cookie("", 0)])

        if method == "GET" and p == ["datasets"]:
            rows = c.execute("SELECT * FROM datasets ORDER BY n").fetchall()
            return self.send(200, [public(d, user) for d in rows])
        if method == "GET" and p == ["activity"]:
            rows = c.execute("SELECT at,who,action,dataset_id,title FROM activity ORDER BY id DESC LIMIT 8").fetchall()
            return self.send(200, [dict(r) for r in rows])
        if method == "POST" and p == ["inspect"]:
            need()
            return self.send(200, inspect(str(data.get("url", "")).strip()))
        if method == "POST" and p == ["datasets"]:
            cols, meta = validate(data, True, {}, user)
            if cols["url"] and c.execute("SELECT 1 FROM datasets WHERE url=?", (cols["url"],)).fetchone():
                raise Err(422, "This service is already registered.", {"url": "Another record uses this address."})
            did = uuid.uuid4().hex
            n = c.execute("SELECT COALESCE(MAX(n),0)+1 FROM datasets").fetchone()[0]
            c.execute("INSERT INTO datasets VALUES(?,?,?,?,?,?,?,0,?,?,?,0,?,1,?,?)",
                      (did, n, cols["title"], cols["slug"], cols["geometry"], cols["theme"], meta["cust"], cols["url"],
                       cols["kind"], json.dumps(meta), user["id"], now(), now()))
            log("registered", did, cols["title"])
            return self.send(201, public(get(did), user))
        if len(p) == 2 and p[0] == "datasets":
            d = get(p[1])
            if method == "PUT":
                if not can_edit(user, d):
                    raise Err(403, "You can edit records you registered or that your institution looks after.")
                if data.get("version") != d["version"]:
                    raise Err(409, "Someone else saved this record. Reload it before saving your changes.")
                old = json.loads(d["meta"])
                cols, meta = validate(data, not d["seeded"], old, user)
                c.execute("UPDATE datasets SET title=?,theme=?,geometry=?,url=?,kind=?,meta=?,version=version+1,"
                          "updated=? WHERE id=?", (cols["title"], cols["theme"], cols["geometry"], cols["url"],
                                                   cols["kind"], json.dumps(meta), now(), d["id"]))
                log("updated", d["id"], cols["title"])
                return self.send(200, public(get(d["id"]), user))
            if method == "DELETE":
                if d["seeded"] or not (user["role"] == "admin" or d["owner_id"] == user["id"]):
                    raise Err(403, "You cannot delete this record.")
                c.execute("DELETE FROM datasets WHERE id=?", (d["id"],))
                log("removed", "", d["title"])
                return self.send(200, {"ok": True})
        if method == "GET" and len(p) == 3 and p[0] == "datasets" and p[2] == "features":
            d = get(p[1])
            if not d["url"]:
                raise Err(404, "No service address is registered for this dataset.")
            if json.loads(d["meta"]).get("acc") in ("Restricted", "Internal") and not user:
                raise Err(401, "This dataset has restricted access. Sign in to preview it.")
            url, kind = d["url"], d["kind"]
            c.commit()
            return self.send(200, cached_features(url, kind))

        if p[0] == "users":
            need(admin=True)
            if method == "GET" and len(p) == 1:
                rows = c.execute("SELECT id,name,email,institution,role,status,created FROM users ORDER BY "
                                 "status='pending' DESC, name").fetchall()
                return self.send(200, [dict(r) for r in rows])
            if method == "PUT" and len(p) == 2:
                if str(user["id"]) == p[1]:
                    raise Err(400, "Ask another administrator to change your own account.")
                status, role = data.get("status"), data.get("role")
                if status not in ("active", "disabled", "pending") or role not in ("admin", "contributor"):
                    raise Err(400, "Bad request.")
                c.execute("UPDATE users SET status=?, role=? WHERE id=?", (status, role, p[1]))
                if status != "active":
                    c.execute("DELETE FROM sessions WHERE user_id=?", (p[1],))
                return self.send(200, {"ok": True})
        raise Err(404, "Not found.")


def main():
    ap = argparse.ArgumentParser(description="Rwanda Geospatial Catalog server")
    ap.add_argument("command", nargs="?", default="run", choices=["run", "create-admin"])
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    a = ap.parse_args()
    init_db()
    if a.command == "create-admin":
        email, name = input("Email: "), input("Full name: ")
        inst = input(f"Institution ({', '.join(INSTITUTIONS)} or Other): ")
        pw = os.environ.get("RWANDA_CATALOG_ADMIN_PASSWORD") or getpass.getpass("Password (10+ characters): ")
        try:
            with db() as c:
                create_user(c, email, name, inst, pw, "admin", "active")
        except Err as e:
            sys.exit(f"{e.message} {e.fields}")
        print("Administrator created.")
        return
    with db() as c:
        if not c.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
            print("No administrator yet. Stop the server and run:  python3 server.py create-admin")
    print(f"Catalog running at http://{a.host}:{a.port}")
    ThreadingHTTPServer((a.host, a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
