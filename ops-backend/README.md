# Grimoire Ops Backend (`/grimoire-ops/*`) Deployment Guide

**Tasogare Grimoire** works completely standalone with standard Komari installations (Grimoire Book View, Card View, custom fonts, magic circle, cursors, and mascots require no backend changes).

If you also want **live local weather motes** and **extended ops telemetry** (3-ISP route tracing, IP capability & streaming unlock matrix, 24h host oversell/disk trends, and BGP upstream summary), you can deploy the companion `/grimoire-ops/*` microservice included in this folder or build your own compatible service following the JSON schemas below.

---

## 1. Architecture

```text
Browser ──▶ Caddy / Nginx (TLS + /assets immutable cache)
               ├── /grimoire-ops/* ──▶ 127.0.0.1:25780 (grimoire_ops.py)
               │                         ├── Read-only telemetry JSONs in /var/lib/grimoire-ops/
               │                         ├── Live weather proxy (Open-Meteo, no API key required)
               │                         └── Admin actions (authenticated via Komari /api/me)
               └── /*               ──▶ 127.0.0.1:25774 (Komari Server)
```

---

## 2. Quick Setup (Using `grimoire_ops.py`)

```bash
# 1. Create directories
sudo mkdir -p /opt/grimoire-ops /etc/grimoire-ops /var/lib/grimoire-ops

# 2. Copy backend script & example node config
sudo cp ops-backend/grimoire_ops.py /opt/grimoire-ops/
sudo cp ops-backend/nodes.example.json /etc/grimoire-ops/nodes.json

# 3. Install and customize systemd service
sudo cp ops-backend/grimoire-ops.service /etc/systemd/system/
# Edit ALLOWED_HOSTS (your panel domain), WEATHER_CITY / LAT / LON / TZ
sudo nano /etc/systemd/system/grimoire-ops.service

sudo systemctl daemon-reload
sudo systemctl enable --now grimoire-ops
```

### Reverse Proxy Configuration

**Caddy** (see [`Caddyfile.example`](Caddyfile.example)):

```caddy
handle /grimoire-ops/* {
    reverse_proxy 127.0.0.1:25780
}
reverse_proxy 127.0.0.1:25774
```

**Nginx**:

```nginx
location /grimoire-ops/ {
    proxy_pass http://127.0.0.1:25780;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}
```

> **Security Tip:** Make sure `ALLOWED_HOSTS` in `grimoire-ops.service` matches your public panel domain (and port if non-443) so CSRF/Origin validation passes for admin actions.

---

## 3. Data Directory & Collector Integration (`/var/lib/grimoire-ops/*.json`)

`grimoire_ops.py` automatically handles `/grimoire-ops/weather` via Open-Meteo.  
For the other 4 read-only modules, you can schedule your own cron/systemd-timer scripts (MTR / traceroute, IP quality check, CPU steal & ioping, BGP.tools / RIPEstat) to write JSON files into `/var/lib/grimoire-ops/`:

### `GET /grimoire-ops/weather`
Returned automatically by `grimoire_ops.py`:
```json
{
  "city": "Tokyo",
  "code": 0,
  "label": "晴",
  "kind": "clear",
  "level": 0,
  "temp": 18.4,
  "wind": 6.5,
  "is_day": 1,
  "updated": 1764750000
}
```
- `kind`: `"clear" | "rain" | "storm" | "snow" | "fog"` (`level`: `0..3` controls particle density)

### `GET /grimoire-ops/routes` (`routes.json`)
Keyed by Komari client `uuid`:
```json
{
  "updated": 1764750000,
  "running": false,
  "running_nodes": [],
  "nodes": {
    "00000000-0000-4000-8000-000000000001": {
      "name": "Node-Alpha",
      "updated": 1764750000,
      "cities": {
        "山东": {
          "电信": { "line": "CN2 GIA", "tier": "精品", "rtt": 45.2, "status": "ok", "hops": [] },
          "联通": { "line": "4837", "tier": "优质", "rtt": 52.0, "status": "ok", "hops": [] },
          "移动": { "line": "CMI", "tier": "优质", "rtt": 58.1, "status": "ok", "hops": [] }
        }
      },
      "go": {
        "北京": {
          "电信": { "line": "CN2 GIA", "tier": "精品", "vote": { "n": 2, "valid": 2, "agree": 2 } }
        }
      }
    }
  }
}
```

### `GET /grimoire-ops/ipq` (`ipq.json`)
```json
{
  "updated": 1764750000,
  "nodes": {
    "00000000-0000-4000-8000-000000000001": {
      "at": 1764750000,
      "v4": {
        "asn": "AS64496",
        "org": "Example Hosting Ltd",
        "country": "JP",
        "type": { "usage": "isp", "company": "isp" },
        "risk": { "ip2loc": 5, "scam": 0, "ipapi": "0.00%", "abuse": 0 },
        "unlock": {
          "ChatGPT": { "status": "yes", "region": "JP", "type": "native" },
          "Netflix": { "status": "yes", "region": "JP", "type": "native" }
        }
      }
    }
  }
}
```

### `GET /grimoire-ops/health` (`health.json`) & `GET /grimoire-ops/upstream` (`upstream.json`)
- **`health.json`**: Maps `uuid` → `{ "steal_pct": 0.2, "disk_ms": 1.1, "bbr": true, "hist": [...] }`
- **`upstream.json`**: Maps `uuid` → `{ "asn": "AS64496", "upstreams": [{ "name": "NTT", "pct": 62 }] }`

---

## 4. Admin Action Hooks (Optional)

Logged-in Komari administrators get two extra buttons in the UI when `/grimoire-ops/api/nodes` returns node UUIDs:
- `POST /grimoire-ops/api/backtrace` (`{"node": "<uuid>"}`) → triggers `COLLECTOR_BACKTRACE`
- `POST /grimoire-ops/api/ipq` (`{"node": "<uuid>"}`) → triggers `COLLECTOR_IPQ`
- `POST /grimoire-ops/api/run` (`{"node": "<uuid>", "preset": "three|route|sys|top|ports|svc|login|traffic"}`) → runs read-only SSH forced-command preset on the target node.
