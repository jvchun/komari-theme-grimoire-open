<div align="center">

# Tasogare Grimoire · Open Edition（黄昏魔导书 · 开源纯净版）

**A character-free isekai grimoire theme for [Komari Monitor](https://github.com/komari-monitor/komari)**  
*无人物立绘开源纯净版 —— 双页魔导书 · 手绘皮质封面 · 矢量旋转魔法阵 · 定制鎏金指针*

[![Release](https://img.shields.io/badge/version-v2.7.0--open-d6ae66?style=flat-square)](https://github.com/jvchun/komari-theme-grimoire-open/releases)
[![Komari](https://img.shields.io/badge/Komari-Theme-4c6ef5?style=flat-square)](https://github.com/komari-monitor/komari)
[![Upstream](https://img.shields.io/badge/Based%20on-komari--theme--tasogare-8c6d46?style=flat-square)](https://github.com/tryingmeow/komari-theme-tasogare)

[简体中文](#-简体中文) | [English](#-english)

![Grimoire Cover Preview](tasogare/preview.png)

</div>

---

## 🇨🇳 简体中文

### 📌 关于本版本（Open Edition）

这是 **Tasogare Grimoire（黄昏魔导书）** 的**开源纯净版**：
- **完全移除所有第三方/个人人物立绘与 Q 版角色图**（不含 `mascot.webp` 与 `mascots/*`），可放心直接部署、二次修改与开源分发，不会触发任何 404 裂图。
- **纯矢量魔法阵纹章替代**：魔导书封面拱窗与节点档案页右上角均自动展示高清晰度旋转矢量魔法阵（`magic-circle-v2.svg`）与鎏金径向光晕。
- **完整保留全部核心功能与视觉升级**：手绘皮质日夜封面、固定 `608px` 零跳动双页魔导书、手机羊皮卷轴、霞鹜文楷 + Cinzel 自托管子集字体、定制奇幻矢量指针与 `/grimoire-ops/*` 扩展观测面板。

---

### ✨ 核心特性

1. **双阅读视图（魔导书视图 & 卡片视图）**
   - **手绘皮质封面**：内置日间暖棕皮面与夜间深蓝秘典两套高精封面（`journal-cover-day.webp` / `journal-cover-night.webp`），拱窗内嵌缓慢旋转的金色矢量魔法阵。
   - **固定比例双页书签排版**：桌面端锁定 `608px` 对开书页尺寸并开启 `scrollbar-gutter: stable`，同时对齐左页头部、传输栏与右页三网/诊断区块基准线，翻页切换零高度跳动。
   - **移动端羊皮卷轴排版**：屏幕宽度 `<= 700px` 自动切换为带黄铜卷轴木柄的羊皮长卷，自然纵向展开阅读。

2. **字体、魔法阵与鼠标指针细节**
   - **自托管混合字体**：子集化 **霞鹜文楷（LXGW WenKai）**（核心字库 `371 KB` + 扩展字符 `unicode-range` 懒加载）搭配 **Cinzel** 衬线字母数字，避免浏览器默认印刷宋体感。
   - **矢量旋转魔法阵**：纯 SVG 几何与符文线条（`magic-circle-v2.svg`），高清屏幕不发虚。
   - **定制奇幻矢量指针**：仅在桌面细指针设备（`@media (pointer:fine)`）启用——鎏金罗盘箭头（默认）、星辉魔杖（悬停可点击按钮/条目）、衬线金纹 I 型标（搜索框/输入栏）。

3. **扩展观测与诊断模块（纯前端可用 + 可选伴生后端）**
   - 无需任何后端修改即可完成基础节点监控、资源负载与魔导书/卡片切换；
   - 按需部署 [`ops-backend/`](ops-backend/README.md) 后可进一步开启三网延迟/逐跳路由、IP 能力与流媒体解锁、宿主体检、BGP 上游与实时天气动效。

---

### 📦 快速安装

#### 方式一：导入预构建压缩包（推荐）
1. 前往 [**GitHub Releases**](https://github.com/jvchun/komari-theme-grimoire-open/releases) 下载 `tasogare-grimoire-open-v2.7.0.zip`。
2. 登录 **Komari 管理后台 → 主题管理（Themes）**，上传该 zip 安装包。
3. 启用 **Tasogare Grimoire 黄昏魔导书 (Open)**（`short: tasogare`）。

#### 方式二：从源码构建
需要 Node.js（推荐 v20+ / v22+）：

```bash
git clone https://github.com/jvchun/komari-theme-grimoire-open.git
cd komari-theme-grimoire-open

# 构建压缩 CSS/JS、生成哈希文件名、检查资源完整性并输出安装 zip
node scripts/build-theme.mjs

# 运行自动化测试（静态检查 + 沙盒运行 + 模拟服务测试）
node --test scripts/test-theme.mjs
```

本地离线模拟预览：

```bash
python3 preview-server.py
```

---

### 🔌 可选伴生后端（`/grimoire-ops/*`）

主题核心 UI **不依赖任何外部后端**即可在标准 Komari 上正常运行。若需要开启天气粒子与深度网络/宿主体检，仓库内置了一套零第三方依赖的 Python 伴生后端模板：

| 接口路径 | 功能说明 | 是否必需 |
| :--- | :--- | :--- |
| `GET /grimoire-ops/weather` | 实时当地天气（Open-Meteo，免 API Key） | 可选 |
| `GET /grimoire-ops/routes` | 三网（电信/联通/移动）延迟与逐跳 Traceroute 数据 | 可选 |
| `GET /grimoire-ops/ipq` | IP ASN、类型判定、风险评分及流媒体解锁矩阵 | 可选 |
| `GET /grimoire-ops/health` | 宿主机 CPU 争抢、磁盘延迟与 24h 趋势条 | 可选 |
| `GET /grimoire-ops/upstream` | BGP 上游运营商与带宽占比 | 可选 |
| `POST /grimoire-ops/api/*` | 管理员登录后触发一键测绘与只读诊断 | 可选 |

完整部署教程、`systemd` 模板、Caddy/Nginx 配置与标准 JSON 数据格式见 [**ops-backend/README.md**](ops-backend/README.md)。

---

### 🙏 致谢与协议

- **上游主题**：基于 [tryingmeow/komari-theme-tasogare](https://github.com/tryingmeow/komari-theme-tasogare)（`n0_rep1y`）魔改重构。
- **监控平台**：[Komari Monitor](https://github.com/komari-monitor/komari)。
- **开源字体**：内置子集化 [霞鹜文楷 (LXGW WenKai)](https://github.com/lxgw/LxgwWenKai) 与 [Cinzel](https://fonts.google.com/specimen/Cinzel)，遵循 **SIL Open Font License 1.1 (OFL-1.1)**。

---

## 🌐 English

### 📌 About Open Edition

This is the **character-free Open Edition** of **Tasogare Grimoire**:
- **Zero character artwork**: All anime character illustrations (`mascot.webp`, `mascots/*`) are completely stripped, making the repository clean for public forks and redistribution with zero missing-image 404s.
- **Pure Vector Magic Circle Emblem**: Displays the crisp animated golden SVG rune circle (`magic-circle-v2.svg`) inside the cover arch and node dossier header.
- **Full Feature Parity**: Retains the hand-painted leather covers, locked `608px` dual-page Grimoire spread, mobile parchment scroll, self-hosted `LXGW WenKai` + `Cinzel` fonts, custom gilded SVG cursors (`@media (pointer:fine)`), and optional `/grimoire-ops/*` telemetry modules.

---

### 📦 Installation

#### Method 1: Upload Release Package (Recommended)
1. Download `tasogare-grimoire-open-v2.7.0.zip` from [**GitHub Releases**](https://github.com/jvchun/komari-theme-grimoire-open/releases).
2. Upload via **Komari Admin Panel → Themes** and activate **Tasogare Grimoire (Open)**.

#### Method 2: Build from Source
Requires Node.js v20+:

```bash
git clone https://github.com/jvchun/komari-theme-grimoire-open.git
cd komari-theme-grimoire-open

node scripts/build-theme.mjs
node --test scripts/test-theme.mjs
```

Run local mock preview server:

```bash
python3 preview-server.py
```

---

### 🔌 Optional Companion Backend (`/grimoire-ops/*`)

Base monitoring, Book View, Card View, fonts, magic circle, and custom cursors work **standalone** without any companion service. To enable weather motes, 3-ISP traceroutes, IP capability checks, host steal trends, and BGP upstreams, follow [**ops-backend/README.md**](ops-backend/README.md) (`grimoire_ops.py` + `systemd` + Caddy/Nginx).

---

### 🙏 Credits & License

- **Upstream Theme**: Based on [komari-theme-tasogare](https://github.com/tryingmeow/komari-theme-tasogare) by `n0_rep1y`.
- **Platform**: [Komari Monitor](https://github.com/komari-monitor/komari).
- **Fonts**: Subsetted [LXGW WenKai](https://github.com/lxgw/LxgwWenKai) & [Cinzel](https://fonts.google.com/specimen/Cinzel) under **SIL Open Font License 1.1 (OFL-1.1)**.
