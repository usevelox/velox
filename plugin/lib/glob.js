'use strict';
// gitignore-flavoured globs: "**" any depth, "*" within a segment, "?" one char.
// A pattern without "/" matches the basename at any depth.
function compile(pattern) {
  let p = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  const anchored = p.includes('/');
  if (p.startsWith('/')) p = p.slice(1);
  let re = '';
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*') {
      if (p[i + 1] === '*') {
        i++;
        if (p[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  const body = anchored ? '^' + re + '(?:/.*)?$' : '(?:^|/)' + re + '(?:/.*)?$';
  return new RegExp(body);
}
function matcher(patterns) {
  const res = (patterns || []).map(compile);
  return rel => res.some(r => r.test(rel.replace(/\\/g, '/')));
}
module.exports = { compile, matcher };
