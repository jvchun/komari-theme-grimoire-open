import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { minifyCss, minifyEs5 } from "./minify.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT, "src");
const SRC_CSS_DIR = path.join(SRC_DIR, "css");
const SRC_JS_DIR = path.join(SRC_DIR, "js");
const THEME_DIR = path.join(ROOT, "tasogare");
const DIST_DIR = path.join(THEME_DIR, "dist");
const ASSETS_DIR = path.join(DIST_DIR, "assets");

const CSS_ORDER = [
  "01-base.css",
  "02-modules.css",
  "03-hx.css",
  "04-polish-responsive.css",
  "05-ranoa-book.css"
];

const JS_ORDER = [
  "tasogare-bus.js",
  "tasogare-details.js",
  "tasogare-lines.js",
  "tasogare-ipq.js",
  "tasogare-weather.js",
  "tasogare-compact.js",
  "tasogare-hx.js",
  "tasogare-fx.js",
  "tasogare-pets.js",
  "tasogare-wardrobe.js",
  "tasogare-book.js"
];

function shortHash(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex").slice(0, 8);
}

function buildExtensionBundles() {
  if (!fs.existsSync(SRC_DIR)) {
    throw new Error("Missing src/ directory");
  }

  let cssRawTotal = 0;
  const cssParts = CSS_ORDER.map((name) => {
    const raw = fs.readFileSync(path.join(SRC_CSS_DIR, name), "utf8");
    cssRawTotal += raw.length;
    return minifyCss(raw);
  });
  const cssMin = cssParts.join("\n");
  const cssHash = shortHash(cssMin);
  const cssFile = `tasogare-ext.${cssHash}.min.css`;

  let jsRawTotal = 0;
  const jsParts = JS_ORDER.map((name) => {
    const raw = fs.readFileSync(path.join(SRC_JS_DIR, name), "utf8");
    jsRawTotal += raw.length;
    const min = minifyEs5(raw);
    new vm.Script(min, { filename: `min/${name}` });
    return min;
  });
  const jsMin = jsParts.join(";\n");
  const jsHash = shortHash(jsMin);
  const jsFile = `tasogare-ext.${jsHash}.min.js`;
  new vm.Script(jsMin, { filename: jsFile });

  // Clean out previous custom tasogare-* files and previous tasogare-ext.* bundles in dist/assets/
  for (const f of fs.readdirSync(ASSETS_DIR)) {
    if (/^tasogare-.*\.(?:css|js)$/i.test(f)) {
      fs.unlinkSync(path.join(ASSETS_DIR, f));
    }
  }

  fs.writeFileSync(path.join(ASSETS_DIR, cssFile), cssMin, "utf8");
  fs.writeFileSync(path.join(ASSETS_DIR, jsFile), jsMin, "utf8");

  const tplHtml = fs.readFileSync(path.join(SRC_DIR, "index.html"), "utf8");
  const builtHtml = tplHtml
    .replace("<!-- TASOGARE_EXT_CSS -->", `<link rel="stylesheet" href="/assets/${cssFile}" />`)
    .replace("<!-- TASOGARE_EXT_JS -->", `<script defer src="/assets/${jsFile}"></script>`);
  fs.writeFileSync(path.join(DIST_DIR, "index.html"), builtHtml, "utf8");

  const cssSaved = ((1 - cssMin.length / cssRawTotal) * 100).toFixed(1);
  const jsSaved = ((1 - jsMin.length / jsRawTotal) * 100).toFixed(1);
  console.log(
    `Bundled CSS: ${(cssRawTotal / 1024).toFixed(1)} KB -> ${(cssMin.length / 1024).toFixed(1)} KB (-${cssSaved}%) [${cssFile}]`
  );
  console.log(
    `Bundled JS:  ${(jsRawTotal / 1024).toFixed(1)} KB -> ${(jsMin.length / 1024).toFixed(1)} KB (-${jsSaved}%) [${jsFile}]`
  );
}

function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = buildCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(mtime) {
  const d = new Date(mtime);
  const dosTime =
    ((d.getHours() & 0x1f) << 11) |
    ((d.getMinutes() & 0x3f) << 5) |
    ((d.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, d.getFullYear()) - 1980) & 0x7f) << 9) |
    (((d.getMonth() + 1) & 0x0f) << 5) |
    (d.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function collectFiles(dir, baseRel = "") {
  const list = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    if (/\.bak($|-|_)/i.test(ent.name) || ent.name === ".DS_Store") continue;
    const full = path.join(dir, ent.name);
    const rel = baseRel ? `${baseRel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      list.push(...collectFiles(full, rel));
    } else if (ent.isFile()) {
      list.push({ full, rel });
    }
  }
  return list;
}

function createZip(files, outPath) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const f of files) {
    const data = fs.readFileSync(f.full);
    const stat = fs.statSync(f.full);
    const compressed = zlib.deflateRawSync(data, { level: 6 });
    const useDeflate = compressed.length < data.length;
    const payload = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(data);
    const nameBuf = Buffer.from(f.rel.replace(/\\/g, "/"), "utf8");
    const { dosTime, dosDate } = toDosTimeDate(stat.mtimeMs);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(data.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(data.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(outPath, Buffer.concat([...localParts, centralBuf, eocd]));
}

function todayStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

buildExtensionBundles();
execFileSync(process.execPath, [path.join(ROOT, "scripts", "check-theme.mjs")], { stdio: "inherit" });

if (!process.argv.includes("--no-zip")) {
  const outArgIdx = process.argv.indexOf("--out");
  const outPath = outArgIdx >= 0 && outArgIdx + 1 < process.argv.length && process.argv[outArgIdx + 1]
    ? path.resolve(ROOT, process.argv[outArgIdx + 1])
    : path.join(ROOT, `tasogare-grimoire-open-${todayStamp()}.zip`);

  const files = collectFiles(THEME_DIR);
  createZip(files, outPath);
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`Built ${path.relative(ROOT, outPath)} (${files.length} files, ${sizeKb} KB).`);
}
