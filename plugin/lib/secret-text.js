'use strict';
// Turns a secrets file into plain lines (RTF, HTML, Markdown or text), and into an outline that is safe to
// show: known label words, address hosts and "<email>" stay, everything else becomes "<hidden>".

const CP1252 = { 0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0xa0: ' ' };
const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'listtable', 'listoverridetable', 'expandedcolortbl', 'generator', 'fldinst', 'header', 'footer', 'themedata', 'datastore']);

function rtfToText(rtf) {
  let out = '', skip = false, uc = 1, drop = 0;
  const stack = [];
  const put = s => { if (skip) return; if (drop > 0) { drop--; return; } out += s; };
  const re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n])/gi;
  for (let m; (m = re.exec(rtf));) {
    if (m[5] === '{') stack.push([skip, uc]);
    else if (m[5] === '}') { [skip, uc] = stack.pop() || [false, 1]; drop = 0; }
    else if (m[1]) {
      const w = m[1], n = m[2] === undefined ? null : Number(m[2]);
      if (SKIP.has(w)) skip = true;
      else if (w === 'uc') uc = n;
      else if (w === 'u') { drop = 0; put(String.fromCharCode(n < 0 ? n + 65536 : n)); drop = skip ? 0 : uc; }
      else if (['par', 'line', 'sect', 'page', 'row'].includes(w)) { drop = 0; put('\n'); }
      else if (w === 'cell') { drop = 0; put(' | '); } else if (w === 'tab') { drop = 0; put('\t'); }
      else if (w === 'emdash') put('—'); else if (w === 'endash') put('–'); else if (w === 'bullet') put('•');
      else if (w === 'lquote') put('‘'); else if (w === 'rquote') put('’'); else if (w === 'ldblquote') put('“'); else if (w === 'rdblquote') put('”');
      else if (w === 'bin') re.lastIndex += n || 0;
    } else if (m[3]) { const c = parseInt(m[3], 16); put(CP1252[c] || String.fromCharCode(c)); }
    else if (m[4]) {
      if (m[4] === '*') skip = true;
      else if (m[4] === '\n' || m[4] === '\r') { drop = 0; put('\n'); }
      else if (m[4] === '~') put(' '); else if (m[4] === '_') put('-'); else if ('\\{}'.includes(m[4])) put(m[4]);
    } else if (m[6]) put(m[6]);
  }
  return out;
}

const htmlToText = h => h.replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, '').replace(/<\/(td|th)>/gi, ' | ').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d|pre)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

function toText(buffer, file = '') {
  let t;
  if (buffer[0] === 0xff && buffer[1] === 0xfe) t = buffer.toString('utf16le');
  else t = buffer.toString('utf8');
  t = t.replace(/^\ufeff/, '');
  if (/^PK\x03\x04|^%PDF|\0/.test(t.slice(0, 2000))) throw new Error('this kind of file cannot be read; save it as plain or rich text');
  if (/^\s*\{\\rtf/.test(t)) t = rtfToText(t);
  else if (/\.html?$/i.test(file) || /^\s*<(!doctype|html)/i.test(t)) t = htmlToText(t);
  return t.replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2028\u2029]/g, '\n');
}

const SAFE = new Set(`a access account accounts address admin administrator agent agents and api app as at backend client code
console credential credentials customer customers dashboard database db details dev development email e-mail environment env
for frontend here host id in info is key link live local log login mail main manage management manager message messages mobile mysql n8n name
new nginx number of old on operator or our owner page panel pass password passwords phone please port portainer portal postgres
pre-prod prod production proxy pwd qa redis role root secret server service sign site sms ssh stage staging stg super
supervisor support swagger system team tenant test testing the this to token uat url use user username users view vpn web website with you your`.split(/\s+/));
const PASS_WORD = /^(pass|password|passwords|pwd|passwd|passcode|pin|secret|token|key|كلمة|المرور)$/i;
const USER_WORD = /^(user|username|email|e-mail|login|mail|phone|mobile)$/i;
const bare = w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// A line's words. "Password:abc" counts as two words, so a value can be pointed at on its own.
const words = line => line.trim().split(/\s+/).filter(Boolean).flatMap(w => {
  const m = w.match(/^([\p{L}-]{2,20}[:=])(?!\/\/)(.+)$/u);
  return m ? [m[1], m[2]] : [w];
});

// One masked line per line of text. After a password label everything is hidden; so is a bare line that
// follows a user name, an address or a password label, because that is where an unlabelled password sits.
function outline(text) {
  let expect = false;
  return text.split(/\r?\n/).map(line => {
    const ws = words(line);
    if (!ws.length) return '';
    const labelled = ws.some(w => /[:=]$/.test(w)) || ws.some(w => PASS_WORD.test(bare(w)) || USER_WORD.test(bare(w)));
    let hide = expect && !labelled, sawUser = false;
    const out = ws.map(w => {
      const b = bare(w), url = w.match(/https?:\/\/[^\s"'<>)\]]+/i);
      if (!hide && url) { sawUser = true; try { return `<address ${new URL(url[0]).host}>`; } catch { return '<hidden>'; } }
      if (!hide && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(b)) { sawUser = true; return '<email>'; }
      if (!b) return w.length <= 2 && !hide ? w : '<hidden>';
      if (PASS_WORD.test(b) && !hide) { hide = true; return w.replace(/[^\p{L}:=-]/gu, ''); }
      if (hide) return '<hidden>';
      if (USER_WORD.test(b)) sawUser = true;
      return SAFE.has(b.toLowerCase()) && w.length <= b.length + 2 ? w : '<hidden>';
    });
    const endsWithPassLabel = PASS_WORD.test(bare(ws[ws.length - 1]));
    const complete = /<email>.*<hidden>/.test(out.join(' ')); // "name@host password": nothing more to come
    expect = endsWithPassLabel || (sawUser && !complete);
    return out.join(' ');
  });
}

// The value a reference points at: "line 4", "line 4 word 2" or "line 4 words 2-3".
function pick(text, ref) {
  const m = String(ref).match(/^line (\d+)(?: words? (\d+)(?:-(\d+))?)?$/i);
  if (!m) return undefined;
  const line = text.split(/\r?\n/)[m[1] - 1];
  if (line === undefined) return null;
  if (!m[2]) return line.trim() || null;
  return words(line).slice(m[2] - 1, m[3] || m[2]).join(' ') || null;
}

module.exports = { toText, rtfToText, outline, pick };
