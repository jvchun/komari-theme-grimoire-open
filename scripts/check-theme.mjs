import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT, "src");
const SRC_CSS_DIR = path.join(SRC_DIR, "css");
const SRC_JS_DIR = path.join(SRC_DIR, "js");
const THEME_DIR = path.join(ROOT, "tasogare");
const DIST_DIR = path.join(THEME_DIR, "dist");
const ASSETS_DIR = path.join(DIST_DIR, "assets");

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}

function warn(msg) {
  warnings.push(msg);
}

/** Strip JS comments, strings, and simple regex literals to avoid false positives in ES5 checks. */
export function stripJsNonCode(src) {
  let out = "";
  let i = 0;
  let prevToken = "";
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < n && src[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
      out += " ";
      continue;
    }
    if (ch === "'" || ch === '"') {
      const q = ch;
      i++;
      while (i < n) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === q) {
          i++;
          break;
        }
        i++;
      }
      out += " '' ";
      prevToken = "str";
      continue;
    }
    if (ch === "`") {
      out += "`";
      i++;
      continue;
    }
    if (
      ch === "/" &&
      (prevToken === "" || "=(,[!&|?:;{}~+-*%^<>".includes(prevToken) || prevToken === "kw")
    ) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < n && src[j] !== "\n") {
        if (src[j] === "\\") {
          j += 2;
          continue;
        }
        if (src[j] === "[") inClass = true;
        else if (src[j] === "]" && inClass) inClass = false;
        else if (src[j] === "/" && !inClass) {
          closed = true;
          j++;
          while (j < n && /[a-z]/i.test(src[j])) j++;
          break;
        }
        j++;
      }
      if (closed) {
        i = j;
        out += " /re/ ";
        prevToken = "re";
        continue;
      }
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[a-zA-Z0-9_$]/.test(src[j])) j++;
      const word = src.slice(i, j);
      out += word;
      prevToken = ["return", "typeof", "void", "delete", "throw", "in", "case", "else"].includes(word)
        ? "kw"
        : "id";
      i = j;
      continue;
    }
    if (!/\s/.test(ch)) prevToken = ch;
    out += ch;
    i++;
  }
  return out;
}

function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, " ");
}

function checkThemeJson() {
  const themeJsonPath = path.join(THEME_DIR, "komari-theme.json");
  if (!fs.existsSync(themeJsonPath)) {
    fail("Missing tasogare/komari-theme.json");
    return;
  }
  try {
    const meta = JSON.parse(fs.readFileSync(themeJsonPath, "utf8"));
    if (meta.preview) {
      const previewPath = path.join(THEME_DIR, meta.preview);
      if (!fs.existsSync(previewPath)) fail(`Missing preview file referenced by komari-theme.json: ${meta.preview}`);
    }
  } catch (err) {
    fail(`Invalid JSON in komari-theme.json: ${err.message}`);
  }
}

function checkNoBackupsInDist() {
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.bak($|-|_)/i.test(ent.name)) {
        fail(`Backup file left inside dist/: ${path.relative(ROOT, full)}`);
      }
    }
  };
  if (fs.existsSync(DIST_DIR)) walk(DIST_DIR);
}

function checkIndexHtml() {
  const indexPath = path.join(DIST_DIR, "index.html");
  if (!fs.existsSync(indexPath)) {
    fail("Missing tasogare/dist/index.html");
    return;
  }
  const html = fs.readFileSync(indexPath, "utf8");
  const refRegex = /<(?:script|link)\b[^>]*(?:src|href)=["'](\/[^"'?#]+)(?:\?[^"']*)?["'][^>]*>/gi;
  const referencedAssets = new Set();
  let m;
  while ((m = refRegex.exec(html)) !== null) {
    const rel = m[1].replace(/^\/+/, "");
    const target = path.join(DIST_DIR, rel);
    if (!fs.existsSync(target)) {
      fail(`index.html references missing file: /${rel}`);
    }
    if (rel.startsWith("assets/")) referencedAssets.add(path.basename(rel));
  }
  if (html.includes("TASOGARE_EXT_CSS") || html.includes("TASOGARE_EXT_JS")) {
    fail("dist/index.html still contains unexpanded build placeholders");
  }
  // Ensure no unreferenced tasogare-*.js/css files remain in dist/assets/
  for (const f of fs.readdirSync(ASSETS_DIR)) {
    if (/^tasogare-.*\.(?:js|css)$/i.test(f) && !referencedAssets.has(f)) {
      fail(`Stale unreferenced asset in dist/assets/: ${f}`);
    }
  }
}

function validateJsDir(dir, filterRe, labelPrefix) {
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter((f) => filterRe.test(f));
  const es6Checks = [
    { re: /`/, label: "template literal backtick" },
    { re: /=>/, label: "arrow function (=>)" },
    { re: /\blet\s+[a-zA-Z_$]/, label: "let declaration" },
    { re: /\bconst\s+[a-zA-Z_$]/, label: "const declaration" },
    { re: /\bclass\s+[a-zA-Z_$]/, label: "ES6 class" },
    { re: /\basync\s+function\b/, label: "async function" },
    { re: /\bawait\s+/, label: "await expression" },
    { re: /\.\.\.[a-zA-Z_$]/, label: "spread/rest syntax (...)" }
  ];
  for (const f of files) {
    const full = path.join(dir, f);
    const raw = fs.readFileSync(full, "utf8");
    try {
      new vm.Script(raw, { filename: `${labelPrefix}${f}` });
    } catch (err) {
      fail(`JS syntax error in ${labelPrefix}${f}: ${err.message}`);
    }
    const code = stripJsNonCode(raw);
    for (const chk of es6Checks) {
      if (chk.re.test(code)) {
        fail(`ES5 violation in ${labelPrefix}${f}: found ${chk.label}`);
      }
    }
    if (/\.innerHTML\s*=/.test(code)) {
      warn(`${labelPrefix}${f} assigns .innerHTML (prefer textContent or DOM APIs)`);
    }
  }
}

function validateCssDir(dir, filterRe, labelPrefix) {
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter((f) => filterRe.test(f));
  const forbidden = [
    { re: /display\s*:\s*(?:inline-)?grid\b/i, label: "CSS grid (display: grid)" },
    { re: /\bgrid-template(?:-[a-z]+)?\s*:/i, label: "grid-template property" },
    { re: /\bcolor-mix\s*\(/i, label: "color-mix()" },
    { re: /:has\s*\(/i, label: ":has() pseudo-class" }
  ];
  for (const f of files) {
    const full = path.join(dir, f);
    const raw = fs.readFileSync(full, "utf8");
    const css = stripCssComments(raw);
    for (const chk of forbidden) {
      if (chk.re.test(css)) {
        fail(`WebView CSS compatibility violation in ${labelPrefix}${f}: found ${chk.label}`);
      }
    }
    const gapMatches = css.match(/(?:^|[;{\s])(?:row-|column-)?gap\s*:[^;}]+/gi) || [];
    for (const gm of gapMatches) {
      if (!/gap\s*:\s*0(?:\s*!important)?\s*$/i.test(gm.trim())) {
        fail(`Disallowed non-zero gap in ${labelPrefix}${f}: "${gm.trim()}"`);
      }
    }
  }
}

export function runThemeChecks() {
  errors.length = 0;
  warnings.length = 0;
  checkThemeJson();
  checkNoBackupsInDist();
  checkIndexHtml();
  validateJsDir(SRC_JS_DIR, /\.js$/i, "src/js/");
  validateJsDir(ASSETS_DIR, /^tasogare-.*\.js$/i, "dist/assets/");
  validateCssDir(SRC_CSS_DIR, /\.css$/i, "src/css/");
  validateCssDir(ASSETS_DIR, /^tasogare-.*\.css$/i, "dist/assets/");
  return { errors: [...errors], warnings: [...warnings] };
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const res = runThemeChecks();
  if (res.warnings.length) {
    console.log("Warnings:");
    for (const w of res.warnings) console.log(`  - ${w}`);
  }
  if (res.errors.length) {
    console.error("Theme check FAILED:");
    for (const e of res.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log("Theme check PASSED: src/ + dist/ ES5 JS, WebView CSS, references, and hygiene all clean.");
}
