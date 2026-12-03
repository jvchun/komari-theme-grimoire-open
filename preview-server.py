"""Local offline preview server for Tasogare Komari theme using sample-data/."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import json
import math
import pathlib
import random
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent
DIST = ROOT / "tasogare" / "dist"
SAMPLE = ROOT / "sample-data"

CITIES = ["山东", "北京", "上海", "广州"]
CARS = ["电信", "联通", "移动"]
TASK_NAME = {("山东", "电信"): "山东电信", ("山东", "联通"): "示例联通", ("山东", "移动"): "山东移动"}


def tname(city, car):
    return TASK_NAME.get((city, car), city + car)


def load_json_or(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def load_samples():
    routes = load_json_or(SAMPLE / "routes.json", {"nodes": {}, "updated": 0})
    ipq = load_json_or(SAMPLE / "ipq.json", {"nodes": {}, "updated": 0})
    health = load_json_or(SAMPLE / "health.json", {"nodes": {
        "00000000-0000-4000-8000-000000000001": {"name": "Node-Alpha", "latest": {"virt": "kvm"}}
    }, "updated": 0})
    upstream = load_json_or(SAMPLE / "upstream.json", {"nodes": {}, "updated": 0})
    weather = load_json_or(SAMPLE / "weather.json", {"city": "Tokyo", "code": 0, "label": "晴", "kind": "clear", "level": 0, "temp": 18.0})
    return routes, ipq, health, upstream, weather


ROUTES, IPQ, HEALTH, UPSTREAM, WEATHER = load_samples()

NODE_META = {
    "Node-Alpha": {"region": "JP", "group": "示例节点", "os": "Debian 12", "arch": "x86_64", "days": 30, "tags": "示例;BGP", "cpu": 12.0, "mem_gb": 4, "mem_pct": 0.35, "disk_gb": 40, "disk_pct": 0.25, "traffic_gb": 1000, "traffic_pct": 0.15, "up_kbps": 120, "down_kbps": 240},
}

TASKS = []
TASK_BY_NAME = {}
tid = 1
for c in CITIES:
    for car in CARS:
        nm = tname(c, car)
        TASKS.append({"id": tid, "name": nm, "interval": 60, "type": "tcping"})
        TASK_BY_NAME[nm] = tid
        tid += 1


NODE_OVERRIDES = {}
DEMO_OFFLINE = False
FAIL_OPS = set()
MOCK_BT_JOBS = {}
MOCK_IPQ_JOBS = {}


def build_nodes():
    out = []
    for idx, (uuid, hnode) in enumerate(HEALTH["nodes"].items()):
        name = hnode.get("name", uuid[:8])
        m = NODE_META.get(name, {})
        ov = NODE_OVERRIDES.get(uuid) or {}
        mem_total = int(m.get("mem_gb", 4) * (1024 ** 3))
        disk_total = int(m.get("disk_gb", 40) * (1024 ** 3))
        tlimit = int(m.get("traffic_gb", 500) * (1024 ** 3)) if m.get("traffic_gb", 0) > 0 else 0
        out.append({
            "uuid": uuid,
            "name": ov.get("name", name),
            "group": ov.get("group", m.get("group", "其他")),
            "region": m.get("region", "US"),
            "os": m.get("os", "Debian 12"),
            "arch": m.get("arch", "x86_64"),
            "virtualization": (hnode.get("latest") or {}).get("virt", "kvm"),
            "cpu_name": "AMD EPYC 7K62",
            "cpu_cores": 2,
            "mem_total": mem_total,
            "disk_total": disk_total,
            "traffic_limit": ov.get("traffic_limit", tlimit),
            "traffic_limit_type": ov.get("traffic_limit_type", "sum"),
            "price": ov.get("price", 4.5 if name != "GY-CN" else 0),
            "currency": ov.get("currency", "$"),
            "billing_cycle": ov.get("billing_cycle", 30),
            "tags": ov.get("tags", m.get("tags", "")),
            "weight": idx,
            "expired_at": ov.get("expired_at", time.strftime("%Y-%m-%dT00:00:00Z", time.gmtime(time.time() + 180 * 86400))),
        })
    return out


def node_rtt(uuid, city, car):
    rnode = (ROUTES.get("nodes") or {}).get(uuid) or {}
    entry = ((rnode.get("cities") or {}).get(city) or {}).get(car) or {}
    rtt = entry.get("rtt")
    if isinstance(rtt, (int, float)) and rtt > 0:
        return round(float(rtt), 1)
    # Fallback realistic latency by region
    name = (HEALTH["nodes"].get(uuid) or {}).get("name", "")
    if name.startswith("HK"):
        return 48.0
    if name.startswith("TYO"):
        return 76.0
    if name.startswith("GY"):
        return 35.0
    return 168.0


def build_latest_status():
    res = {}
    items = list(HEALTH["nodes"].items())
    for idx, (uuid, hnode) in enumerate(items):
        name = hnode.get("name", uuid[:8])
        m = NODE_META.get(name, {})
        mem_total = int(m.get("mem_gb", 4) * (1024 ** 3))
        disk_total = int(m.get("disk_gb", 40) * (1024 ** 3))
        tlimit = int(m.get("traffic_gb", 500) * (1024 ** 3)) if m.get("traffic_gb", 0) > 0 else int(300 * 1024 ** 3)
        tpct = m.get("traffic_pct", 0.25) or 0.25
        tot = int(tlimit * tpct)
        ping_map = {}
        for c in CITIES:
            for car in CARS:
                nm = tname(c, car)
                t_id = TASK_BY_NAME[nm]
                base_ms = node_rtt(uuid, c, car)
                ping_map[str(t_id)] = {
                    "name": nm,
                    "avg": base_ms,
                    "loss": 0.0 if base_ms < 190 else 1.2,
                }
        is_online = not (DEMO_OFFLINE and idx == len(items) - 1)
        res[uuid] = {
            "online": is_online,
            "cpu": m.get("cpu", 15.0) if is_online else 0,
            "ram": int(mem_total * m.get("mem_pct", 0.45)) if is_online else 0,
            "ram_total": mem_total,
            "disk": int(disk_total * m.get("disk_pct", 0.40)) if is_online else 0,
            "disk_total": disk_total,
            "net_in": int(m.get("down_kbps", 300) * 1024) if is_online else 0,
            "net_out": int(m.get("up_kbps", 150) * 1024) if is_online else 0,
            "net_total_up": int(tot * 0.38),
            "net_total_down": int(tot * 0.62),
            "uptime": int(m.get("days", 14) * 86400 + 3600 * 5) if is_online else 0,
            "load": 0.42 if is_online else 0,
            "load5": 0.38 if is_online else 0,
            "load15": 0.31 if is_online else 0,
            "connections": 48 if is_online else 0,
            "connections_udp": 12 if is_online else 0,
            "process": 112 if is_online else 0,
            "processes": 112 if is_online else 0,
            "ping": ping_map,
        }
    return res


def build_ping_records(uuid, hours=1):
    now = time.time()
    records = []
    rng = random.Random(uuid)
    steps = 16
    for i in range(steps):
        ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now - (steps - 1 - i) * 180))
        for c in CITIES:
            for car in CARS:
                nm = tname(c, car)
                t_id = TASK_BY_NAME[nm]
                base = node_rtt(uuid, c, car)
                val = round(max(5.0, base + rng.uniform(-6.0, 12.0)), 1)
                if rng.random() < 0.03:
                    val = -1
                records.append({"task_id": t_id, "time": ts, "value": val})
    return records


def build_load_records(uuid, hours=1):
    now = time.time()
    records = []
    rng = random.Random(uuid + "load")
    for i in range(24):
        ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now - (23 - i) * 150))
        records.append({
            "time": ts,
            "cpu": round(12 + 8 * math.sin(i / 3.0) + rng.uniform(-2, 3), 1),
            "ram": int(1.8 * 1024 ** 3),
            "disk": int(16 * 1024 ** 3),
            "net_in": int((220 + rng.uniform(0, 180)) * 1024),
            "net_out": int((120 + rng.uniform(0, 120)) * 1024),
            "load": round(0.35 + rng.uniform(0, 0.25), 2),
        })
    return records


PUBLIC_INFO = {
    "sitename": "Komari · Tasogare",
    "description": "异世界魔导观测所",
    "theme": "tasogare",
    "theme_settings": {
        "wallpaperDay": "",
        "wallpaperNight": "",
        "subtitle": "",
        "mascotOn": True,
        "petalsOn": True,
        "opsEnabled": False,
        "nqCommand": "",
        "showLatencyOnCard": True,
        "lossSensitivity": "Standard",
        "offlinePosition": "Last",
        "timezone": "Asia/Shanghai",
    },
}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()

    def send_json(self, obj, code=200):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        p = urlparse(self.path)
        qs = parse_qs(p.query)
        if p.path == "/api/public":
            return self.send_json({"status": "success", "data": PUBLIC_INFO})
        if p.path == "/api/me":
            return self.send_json({"logged_in": True, "username": "admin"})
        if p.path == "/api/nodes":
            return self.send_json({"status": "success", "data": build_nodes()})
        if p.path == "/api/task/ping":
            return self.send_json({"status": "success", "data": TASKS})
        if p.path == "/api/records/ping":
            u = (qs.get("uuid") or [""])[0]
            return self.send_json({"status": "success", "data": {"records": build_ping_records(u)}})
        if p.path == "/api/records/load":
            u = (qs.get("uuid") or [""])[0]
            return self.send_json({"status": "success", "data": {"records": build_load_records(u)}})
        if p.path == "/_mock/fail-ops":
            raw = (qs.get("ops") or [""])[0]
            FAIL_OPS.clear()
            for item in raw.split(","):
                item = item.strip()
                if item:
                    FAIL_OPS.add(item)
            return self.send_json({"fail_ops": sorted(FAIL_OPS)})
        if p.path == "/grimoire-ops/routes":
            if "routes" in FAIL_OPS:
                return self.send_json({"error": "mock routes unavailable"}, code=503)
            now = time.time()
            done = [u for u, until in MOCK_BT_JOBS.items() if now >= until]
            for u in done:
                MOCK_BT_JOBS.pop(u, None)
                nd = (ROUTES.get("nodes") or {}).get(u)
                if nd is not None:
                    nd["updated"] = int(now)
            active = [u for u, until in MOCK_BT_JOBS.items() if now < until]
            out = dict(ROUTES)
            out["running"] = len(active) > 0
            out["running_nodes"] = active
            return self.send_json(out)
        if p.path == "/grimoire-ops/ipq":
            if "ipq" in FAIL_OPS:
                return self.send_json({"error": "mock ipq unavailable"}, code=503)
            now = time.time()
            done = [u for u, until in MOCK_IPQ_JOBS.items() if now >= until]
            for u in done:
                MOCK_IPQ_JOBS.pop(u, None)
                nd = (IPQ.get("nodes") or {}).get(u)
                if nd is not None:
                    nd["at"] = int(now)
            active = [u for u, until in MOCK_IPQ_JOBS.items() if now < until]
            out = dict(IPQ)
            out["running"] = len(active) > 0
            out["running_nodes"] = active
            return self.send_json(out)
        if p.path == "/grimoire-ops/health":
            if "health" in FAIL_OPS:
                return self.send_json({"error": "mock health unavailable"}, code=503)
            return self.send_json(HEALTH)
        if p.path == "/grimoire-ops/upstream":
            if "upstream" in FAIL_OPS:
                return self.send_json({"error": "mock upstream unavailable"}, code=503)
            return self.send_json(UPSTREAM)
        if p.path == "/grimoire-ops/weather":
            if "weather" in FAIL_OPS:
                return self.send_json({"error": "mock weather unavailable"}, code=503)
            return self.send_json(WEATHER)
        if p.path == "/grimoire-ops/api/nodes":
            return self.send_json({"nodes": build_nodes()})
        if p.path == "/" or p.path == "":
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):
        p = urlparse(self.path)
        length = int(self.headers.get("Content-Length", "0") or 0)
        body = self.rfile.read(length) if length > 0 else b"{}"
        if p.path == "/api/rpc2":
            req = json.loads(body.decode("utf-8") or "{}")
            return self.send_json({"jsonrpc": "2.0", "id": req.get("id", 1), "result": build_latest_status()})
        if p.path == "/grimoire-ops/api/backtrace":
            data = json.loads(body.decode("utf-8") or "{}")
            uuid = data.get("node") or ""
            if not uuid:
                return self.send_json({"error": "missing node"}, code=400)
            MOCK_BT_JOBS[uuid] = time.time() + 4.0
            return self.send_json({"status": "accepted", "node": uuid}, code=202)
        if p.path == "/grimoire-ops/api/ipq":
            data = json.loads(body.decode("utf-8") or "{}")
            uuid = data.get("node") or ""
            if not uuid:
                return self.send_json({"error": "missing node"}, code=400)
            MOCK_IPQ_JOBS[uuid] = time.time() + 4.0
            return self.send_json({"status": "accepted", "node": uuid}, code=202)
        if p.path.startswith("/api/admin/client/") and p.path.endswith("/edit"):
            uuid = p.path[len("/api/admin/client/"):-len("/edit")]
            data = json.loads(body.decode("utf-8") or "{}")
            ov = NODE_OVERRIDES.setdefault(uuid, {})
            for k in ("name", "group", "tags", "traffic_limit", "traffic_limit_type", "expired_at", "price", "currency", "billing_cycle"):
                if k in data:
                    ov[k] = data[k]
            return self.send_json({"status": "success", "message": "updated"})
        return self.send_json({"error": "read-only mock"}, code=404)

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    DEMO_OFFLINE = "--offline" in sys.argv[1:]
    for a in sys.argv[1:]:
        if a.startswith("--fail-ops="):
            for op in a.split("=", 1)[1].split(","):
                if op.strip():
                    FAIL_OPS.add(op.strip())
    port = int(args[0]) if args else 4173
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Tasogare preview server listening on http://127.0.0.1:{port} (offline_demo={DEMO_OFFLINE})", flush=True)
    srv.serve_forever()
