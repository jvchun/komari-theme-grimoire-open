#!/usr/bin/env python3
"""
grimoire_ops.py — Optional companion ops backend for Tasogare Grimoire.

Listens on localhost (127.0.0.1:25780) behind Caddy / Nginx and serves
/grimoire-ops/* endpoints for live weather, 3-ISP routes, IP capability,
host health, BGP upstream, and admin-authenticated node diagnostics.

Zero third-party dependencies (Python 3.9+ stdlib only).
"""

import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = os.environ.get("GRIMOIRE_OPS_HOST", "127.0.0.1")
PORT = int(os.environ.get("GRIMOIRE_OPS_PORT", "25780"))
KOMARI_URL = os.environ.get("KOMARI_URL", "http://127.0.0.1:25774").rstrip("/")
ALLOWED_HOSTS = {
    h.strip().lower()
    for h in os.environ.get("ALLOWED_HOSTS", "panel.example.com").split(",")
    if h.strip()
}

DATA_DIR = os.environ.get("DATA_DIR", "/var/lib/grimoire-ops")
NODES_CONF = os.environ.get("NODES_CONF", "/etc/grimoire-ops/nodes.json")
SSH_KEY = os.environ.get("SSH_KEY", "/etc/grimoire-ops/id_ed25519")
KNOWN_HOSTS = os.environ.get("KNOWN_HOSTS", os.path.join(DATA_DIR, "known_hosts"))

ROUTES_JSON = os.path.join(DATA_DIR, "routes.json")
IPQ_JSON = os.path.join(DATA_DIR, "ipq.json")
HEALTH_JSON = os.path.join(DATA_DIR, "health.json")
UPSTREAM_JSON = os.path.join(DATA_DIR, "upstream.json")

# Optional collector scripts triggered via admin API if present
COLLECTOR_BACKTRACE = os.environ.get("COLLECTOR_BACKTRACE", "/opt/grimoire-ops/collect_routes.py")
COLLECTOR_IPQ = os.environ.get("COLLECTOR_IPQ", "/opt/grimoire-ops/collect_ipq.py")

WEATHER_CITY = os.environ.get("WEATHER_CITY", "Tokyo")
WEATHER_LAT = os.environ.get("WEATHER_LAT", "35.68")
WEATHER_LON = os.environ.get("WEATHER_LON", "139.77")
WEATHER_TZ = os.environ.get("WEATHER_TZ", "Asia/Tokyo")
WEATHER_TTL = int(os.environ.get("WEATHER_TTL", "1800"))

PRESETS = {
    "three": 40,
    "route": 150,
    "sys": 40,
    "top": 30,
    "ports": 30,
    "svc": 30,
    "login": 40,
    "traffic": 30,
}

WX_LABEL = {
    0: "晴", 1: "晴间多云", 2: "多云", 3: "阴", 45: "雾", 48: "雾凇",
    51: "小毛毛雨", 53: "毛毛雨", 55: "大毛毛雨", 56: "冻毛毛雨", 57: "冻毛毛雨",
    61: "小雨", 63: "中雨", 65: "大雨", 66: "冻雨", 67: "冻雨",
    71: "小雪", 73: "中雪", 75: "大雪", 77: "米雪",
    80: "阵雨", 81: "中阵雨", 82: "强阵雨", 85: "阵雪", 86: "强阵雪",
    95: "雷阵雨", 96: "雷阵雨伴冰雹", 99: "雷阵雨伴冰雹",
}

_wx_lock = threading.Lock()
_wx_cache = {"at": 0, "data": None}
_job_lock = threading.Lock()
_bt_state = {"running": False, "started": 0, "nodes": []}
_ipq_state = {"running": False, "started": 0, "nodes": []}


def wx_kind(code: int):
    if code in (95, 96, 99):
        return "storm", 3
    if code in (71, 73, 75, 77, 85, 86):
        return "snow", (3 if code in (75, 86) else 2 if code == 73 else 1)
    if 51 <= code <= 67 or 80 <= code <= 82:
        return "rain", (3 if code in (65, 67, 82) else 2 if code in (63, 81, 55, 66) else 1)
    if code in (45, 48):
        return "fog", 1
    return "clear", 0


def fetch_weather():
    with _wx_lock:
        now = time.time()
        if _wx_cache["data"] and now - _wx_cache["at"] < WEATHER_TTL:
            return _wx_cache["data"]
        url = (
            "https://api.open-meteo.com/v1/forecast?"
            + urllib.parse.urlencode({
                "latitude": WEATHER_LAT,
                "longitude": WEATHER_LON,
                "current": "temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day",
                "timezone": WEATHER_TZ,
            })
        )
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "grimoire-ops/1.0"})
            with urllib.request.urlopen(req, timeout=8) as resp:
                cur = json.loads(resp.read().decode("utf-8")).get("current") or {}
            code = int(cur.get("weather_code", 0))
            kind, level = wx_kind(code)
            data = {
                "city": WEATHER_CITY,
                "code": code,
                "label": WX_LABEL.get(code, "未知"),
                "kind": kind,
                "level": level,
                "temp": cur.get("temperature_2m"),
                "wind": cur.get("wind_speed_10m"),
                "wind_dir": cur.get("wind_direction_10m"),
                "is_day": cur.get("is_day"),
                "obs": cur.get("time"),
                "updated": int(now),
            }
            _wx_cache.update(at=now, data=data)
            return data
        except Exception as exc:
            sys.stderr.write(f"weather fetch failed: {exc}\n")
            _wx_cache["at"] = now - WEATHER_TTL + 300
            return _wx_cache["data"] or {"error": "天气暂不可用"}


def read_json_file(path: str, fallback: dict):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return fallback
    except Exception as exc:
        sys.stderr.write(f"failed reading {path}: {exc}\n")
        return fallback


def load_nodes():
    return read_json_file(NODES_CONF, {})


def verify_origin(headers) -> bool:
    origin = (headers.get("Origin") or "").strip()
    if origin:
        parsed = urllib.parse.urlparse(origin)
        host = parsed.netloc.lower()
        if host not in ALLOWED_HOSTS:
            return False
    host_hdr = (headers.get("X-Forwarded-Host") or headers.get("Host") or "").strip().lower()
    if host_hdr and host_hdr not in ALLOWED_HOSTS:
        return False
    return True


def verify_komari_admin(headers) -> bool:
    raw_cookie = headers.get("Cookie") or ""
    if not raw_cookie:
        return False
    cookie = SimpleCookie()
    try:
        cookie.load(raw_cookie)
    except Exception:
        return False
    req = urllib.request.Request(
        f"{KOMARI_URL}/api/me",
        headers={"Cookie": raw_cookie, "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read().decode("utf-8"))
            if isinstance(data, dict) and data.get("status") == "error":
                return False
            return bool(data)
    except Exception:
        return False


def run_collector_async(script_path: str, state: dict, uuids):
    if not os.path.isfile(script_path):
        return False
    def _worker():
        try:
            subprocess.run(
                [sys.executable, script_path, "--manual"] + uuids,
                capture_output=True,
                timeout=300,
                stdin=subprocess.DEVNULL,
            )
        finally:
            with _job_lock:
                state.update(running=False, nodes=[])

    with _job_lock:
        if state["running"]:
            return False
        state.update(running=True, started=int(time.time()), nodes=list(uuids))
    threading.Thread(target=_worker, daemon=True).start()
    return True


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _send_json(self, status: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 65536:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path

        if path == "/grimoire-ops/weather":
            return self._send_json(200, fetch_weather())
        if path == "/grimoire-ops/routes":
            data = read_json_file(ROUTES_JSON, {"nodes": {}, "updated": 0})
            data["running"] = _bt_state["running"]
            data["running_nodes"] = _bt_state["nodes"]
            return self._send_json(200, data)
        if path == "/grimoire-ops/ipq":
            data = read_json_file(IPQ_JSON, {"nodes": {}, "updated": 0})
            data["running"] = _ipq_state["running"]
            data["running_nodes"] = _ipq_state["nodes"]
            return self._send_json(200, data)
        if path == "/grimoire-ops/health":
            return self._send_json(200, read_json_file(HEALTH_JSON, {"nodes": {}, "updated": 0}))
        if path == "/grimoire-ops/upstream":
            return self._send_json(200, read_json_file(UPSTREAM_JSON, {"nodes": {}, "updated": 0}))
        if path == "/grimoire-ops/api/nodes":
            if not verify_origin(self.headers):
                return self._send_json(403, {"error": "forbidden origin"})
            if not verify_komari_admin(self.headers):
                return self._send_json(401, {"error": "admin login required"})
            return self._send_json(200, {"nodes": list(load_nodes().keys())})

        return self._send_json(404, {"error": "not found"})

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if not verify_origin(self.headers):
            return self._send_json(403, {"error": "forbidden origin"})
        if not verify_komari_admin(self.headers):
            return self._send_json(401, {"error": "admin login required"})

        try:
            body = self._read_json_body()
        except Exception:
            return self._send_json(400, {"error": "invalid json"})

        nodes = load_nodes()
        uuid = str(body.get("node") or "").strip()

        if path == "/grimoire-ops/api/backtrace":
            if uuid not in nodes:
                return self._send_json(404, {"error": "unknown node"})
            if not run_collector_async(COLLECTOR_BACKTRACE, _bt_state, [uuid]):
                return self._send_json(409, {"error": "collector unavailable or busy"})
            return self._send_json(202, {"ok": True, "node": uuid})

        if path == "/grimoire-ops/api/ipq":
            if uuid not in nodes:
                return self._send_json(404, {"error": "unknown node"})
            if not run_collector_async(COLLECTOR_IPQ, _ipq_state, [uuid]):
                return self._send_json(409, {"error": "collector unavailable or busy"})
            return self._send_json(202, {"ok": True, "node": uuid})

        if path == "/grimoire-ops/api/run":
            preset = str(body.get("preset") or "").strip()
            if uuid not in nodes or preset not in PRESETS:
                return self._send_json(400, {"error": "invalid node or preset"})
            node = nodes[uuid]
            target = f"{node['user']}@{node['host']}"
            try:
                proc = subprocess.run(
                    [
                        "ssh",
                        "-i", SSH_KEY,
                        "-p", str(node.get("port", 22)),
                        "-o", "BatchMode=yes",
                        "-o", "ConnectTimeout=8",
                        "-o", f"UserKnownHostsFile={KNOWN_HOSTS}",
                        target,
                        preset,
                    ],
                    capture_output=True,
                    timeout=PRESETS[preset],
                    stdin=subprocess.DEVNULL,
                )
                return self._send_json(
                    200 if proc.returncode == 0 else 502,
                    {
                        "ok": proc.returncode == 0,
                        "output": proc.stdout.decode("utf-8", errors="replace"),
                        "error": proc.stderr.decode("utf-8", errors="replace") if proc.returncode != 0 else "",
                    },
                )
            except Exception as exc:
                return self._send_json(504, {"error": str(exc)})

        return self._send_json(404, {"error": "not found"})


if __name__ == "__main__":
    os.makedirs(DATA_DIR, exist_ok=True)
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"grimoire-ops listening on http://{HOST}:{PORT}")
    server.serve_forever()
