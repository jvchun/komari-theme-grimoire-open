/**
 * Conservative lossless minifiers for CSS and ES5 JS (zero external dependencies).
 * Designed to avoid breaking data-URI SVGs, calc(), regex literals, or ASI.
 */

export function minifyCss(src) {
  let out = "";
  let i = 0;
  const n = src.length;
  let lastNonWs = "";

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    // Strip CSS comments
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
      continue;
    }

    // Preserve string literals verbatim
    if (ch === "'" || ch === '"') {
      const q = ch;
      let str = ch;
      i++;
      while (i < n) {
        if (src[i] === "\\") {
          str += src[i] + (src[i + 1] || "");
          i += 2;
          continue;
        }
        str += src[i];
        if (src[i] === q) {
          i++;
          break;
        }
        i++;
      }
      out += str;
      lastNonWs = q;
      continue;
    }

    // Preserve url(...) contents verbatim
    if (
      (ch === "u" || ch === "U") &&
      src.slice(i, i + 4).toLowerCase() === "url("
    ) {
      let j = i + 4;
      let quote = "";
      let body = "";
      while (j < n && /\s/.test(src[j])) j++;
      if (src[j] === "'" || src[j] === '"') {
        quote = src[j];
        body += quote;
        j++;
        while (j < n) {
          if (src[j] === "\\") {
            body += src[j] + (src[j + 1] || "");
            j += 2;
            continue;
          }
          body += src[j];
          if (src[j] === quote) {
            j++;
            break;
          }
          j++;
        }
        while (j < n && /\s/.test(src[j])) j++;
        if (src[j] === ")") j++;
      } else {
        while (j < n && src[j] !== ")") {
          body += src[j];
          j++;
        }
        body = body.trim();
        if (src[j] === ")") j++;
      }
      if (lastNonWs === ":") out += "";
      out += "url(" + body + ")";
      i = j;
      lastNonWs = ")";
      continue;
    }

    // Collapse whitespace
    if (/\s/.test(ch)) {
      while (i < n && /\s/.test(src[i])) i++;
      const prev = out[out.length - 1] || "";
      const ahead = src[i] || "";
      if (
        !prev ||
        !ahead ||
        "{};,>".includes(prev) ||
        "{};,>".includes(ahead) ||
        prev === ":"
      ) {
        continue;
      }
      out += " ";
      continue;
    }

    // Drop unnecessary trailing semicolon before '}'
    if (ch === ";") {
      let j = i + 1;
      while (j < n && /\s/.test(src[j])) j++;
      if (src[j] === "/" && src[j + 1] === "*") {
        // Look past comments too? Safe to keep if comment follows, or let loop handle
      }
      if (src[j] === "}") {
        i++;
        continue;
      }
    }

    // Trim single space inserted before ': > , ; {' or before ';'
    if (out.endsWith(" ") && "{};,>:".includes(ch)) {
      // Important: in CSS selectors like `.a :first-child` or `div :not(...)`, space BEFORE ':' matters!
      // Only strip space before '{', '}', ';', ',', '>', NEVER before ':'!
      if (ch !== ":") out = out.slice(0, -1);
    }

    out += ch;
    lastNonWs = ch;
    i++;
  }
  return out.trim();
}

const DIV_AFTER_KW = new Set(["return", "throw", "typeof", "void", "delete", "in", "instanceof", "case", "else", "new", "do"]);
const PUNCT_SET = new Set(["=", "+", "-", "*", "/", "%", "<", ">", "!", "&", "|", "^", "~", "?", ":", ",", ";", "(", ")", "{", "}", "[", "]", "."]);

function needsSpaceBetween(prevTok, nextTok) {
  if (!prevTok || !nextTok) return false;
  const pEnd = prevTok.text[prevTok.text.length - 1];
  const nStart = nextTok.text[0];
  const isWordChar = (c) => /[a-zA-Z0-9_$]/.test(c);
  if (isWordChar(pEnd) && isWordChar(nStart)) return true;
  if ((pEnd === "+" && nStart === "+") || (pEnd === "-" && nStart === "-")) return true;
  if (pEnd === "/" && (nStart === "/" || nStart === "*")) return true;
  if (prevTok.type === "num" && nStart === ".") return true;
  return false;
}

export function minifyEs5(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;
  let prevTok = null;
  let hadNewline = false;

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    if (ch === "\n") {
      hadNewline = true;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") hadNewline = true;
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const q = ch;
      let str = ch;
      i++;
      while (i < n) {
        if (src[i] === "\\") {
          str += src[i] + (src[i + 1] || "");
          i += 2;
          continue;
        }
        str += src[i];
        if (src[i] === q) {
          i++;
          break;
        }
        i++;
      }
      const tok = { type: "str", text: str, nlBefore: hadNewline };
      tokens.push(tok);
      prevTok = tok;
      hadNewline = false;
      continue;
    }

    // Regex literal check: previous token cannot end an expression unless it's a keyword like return/else/typeof
    const canBeRegex =
      !prevTok ||
      (prevTok.type === "punct" && prevTok.text !== ")" && prevTok.text !== "]" && prevTok.text !== "++" && prevTok.text !== "--") ||
      (prevTok.type === "id" && DIV_AFTER_KW.has(prevTok.text));

    if (ch === "/" && canBeRegex) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      let body = "/";
      while (j < n && src[j] !== "\n") {
        if (src[j] === "\\") {
          body += src[j] + (src[j + 1] || "");
          j += 2;
          continue;
        }
        body += src[j];
        if (src[j] === "[") inClass = true;
        else if (src[j] === "]" && inClass) inClass = false;
        else if (src[j] === "/" && !inClass) {
          closed = true;
          j++;
          while (j < n && /[a-z]/i.test(src[j])) {
            body += src[j];
            j++;
          }
          break;
        }
        j++;
      }
      if (closed) {
        const tok = { type: "re", text: body, nlBefore: hadNewline };
        tokens.push(tok);
        prevTok = tok;
        hadNewline = false;
        i = j;
        continue;
      }
    }

    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(next || ""))) {
      let j = i + 1;
      if (ch === "0" && (next === "x" || next === "X")) {
        j++;
        while (j < n && /[0-9a-fA-F]/.test(src[j])) j++;
      } else {
        while (j < n && /[0-9.eE]/.test(src[j])) {
          if ((src[j] === "e" || src[j] === "E") && (src[j + 1] === "+" || src[j + 1] === "-")) {
            j += 2;
            continue;
          }
          j++;
        }
      }
      const tok = { type: "num", text: src.slice(i, j), nlBefore: hadNewline };
      tokens.push(tok);
      prevTok = tok;
      hadNewline = false;
      i = j;
      continue;
    }

    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[a-zA-Z0-9_$]/.test(src[j])) j++;
      const tok = { type: "id", text: src.slice(i, j), nlBefore: hadNewline };
      tokens.push(tok);
      prevTok = tok;
      hadNewline = false;
      i = j;
      continue;
    }

    // Multi-char operators
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    let op = ch;
    if (three === "===" || three === "!==" || three === ">>>" || three === "<<=" || three === ">>=") {
      op = three;
      if (src.slice(i, i + 4) === ">>>=") op = ">>>=";
    } else if (
      two === "==" || two === "!=" || two === "<=" || two === ">=" ||
      two === "&&" || two === "||" || two === "++" || two === "--" ||
      two === "+=" || two === "-=" || two === "*=" || two === "/=" ||
      two === "%=" || two === "&=" || two === "|=" || two === "^=" ||
      two === "<<" || two === ">>"
    ) {
      op = two;
    } else if (!PUNCT_SET.has(ch)) {
      op = ch;
    }
    const tok = { type: "punct", text: op, nlBefore: hadNewline };
    tokens.push(tok);
    prevTok = tok;
    hadNewline = false;
    i += op.length;
  }

  let out = "";
  const SAFE_NO_NL_PREV = new Set([";", "{", "(", "[", ",", "=", ":", "?", "+", "-", "*", "/", "%", "&", "|", "^", "&&", "||", "!", "~", "<", ">", "<=", ">=", "==", "!=", "===", "!=="]);
  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k];
    const prv = k > 0 ? tokens[k - 1] : null;
    if (prv) {
      if (cur.nlBefore) {
        const keepNl =
          !(prv.type === "punct" && SAFE_NO_NL_PREV.has(prv.text)) &&
          !(cur.type === "punct" && (cur.text === ";" || cur.text === ")" || cur.text === "]" || cur.text === ","));
        if (keepNl) out += "\n";
        else if (needsSpaceBetween(prv, cur)) out += " ";
      } else if (needsSpaceBetween(prv, cur)) {
        out += " ";
      }
    }
    out += cur.text;
  }
  return out;
}
