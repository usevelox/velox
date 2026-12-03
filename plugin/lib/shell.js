'use strict';
// Minimal shell-ish parsing. Good enough to classify git commands; not a shell.

// Split a command line into segments on && || ; | and newlines, outside quotes.
function splitSegments(command) {
  const segs = [];
  let cur = '', q = null, i = 0;
  while (i < command.length) {
    const c = command[i], n = command[i + 1];
    if (q) {
      if (c === '\\' && q === '"' && n !== undefined) { cur += c + n; i += 2; continue; }
      if (c === q) q = null;
      cur += c; i++; continue;
    }
    if (c === "'" || c === '"') { q = c; cur += c; i++; continue; }
    if (c === '\\' && n !== undefined) { cur += c + n; i += 2; continue; }
    if ((c === '&' && n === '&') || (c === '|' && n === '|')) { segs.push(cur); cur = ''; i += 2; continue; }
    if (c === ';' || c === '|' || c === '\n') { segs.push(cur); cur = ''; i++; continue; }
    cur += c; i++;
  }
  segs.push(cur);
  return segs.map(s => s.trim()).filter(Boolean);
}

// Tokenize one segment, honouring quotes and backslashes.
function tokenize(segment) {
  const out = [];
  let cur = '', has = false, q = null;
  for (let i = 0; i < segment.length; i++) {
    const c = segment[i];
    if (q) {
      if (c === q) { q = null; continue; }
      if (c === '\\' && q === '"' && i + 1 < segment.length) { cur += segment[++i]; continue; }
      cur += c; continue;
    }
    if (c === "'" || c === '"') { q = c; has = true; continue; }
    if (c === '\\' && i + 1 < segment.length) { cur += segment[++i]; has = true; continue; }
    if (/\s/.test(c)) { if (has || cur) { out.push(cur); cur = ''; has = false; } continue; }
    cur += c; has = true;
  }
  if (has || cur) out.push(cur);
  return out;
}

module.exports = { splitSegments, tokenize };
