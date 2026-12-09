'use strict';
// Learn a team's conventions from its own git history. Pure functions; detect.js feeds them.

const ID = '(?:[A-Z][A-Z0-9]+-\\d+|#\\d+|\\d+)';

// Commit subjects -> { format, confidence, examples }. Format uses Velox placeholders:
// {type} {scope} {desc} {id}. confidence = share of subjects that match the format.
function inferCommitFormat(subjects) {
  const s = subjects.filter(x => x && !/^Merge /.test(x)).slice(0, 60);
  if (s.length < 5) return { format: null, confidence: 0, examples: s.slice(0, 3) };
  const conv = new RegExp('^([a-z]+)(\\([^)]+\\))?!?: ');
  const convN = s.filter(x => conv.test(x)).length;
  const scopeN = s.filter(x => /^[a-z]+\([^)]+\)!?: /.test(x)).length;
  const idAt = {
    bracketEnd: s.filter(x => new RegExp(`\\[${ID}\\]\\s*$`).test(x)).length,
    parenEnd: s.filter(x => new RegExp(`\\(${ID}\\)\\s*$`).test(x)).length,
    prefix: s.filter(x => new RegExp(`^\\[?${ID}\\]?[:\\s-]`).test(x)).length,
    inScope: s.filter(x => new RegExp(`^[a-z]+\\(${ID}\\)`).test(x)).length,
  };
  const share = n => n / s.length;
  let format, matched;
  if (share(convN) >= 0.5) {
    if (share(idAt.inScope) >= 0.4) { format = '{type}({id}): {desc}'; matched = idAt.inScope; }
    else {
      format = share(scopeN) >= 0.4 ? '{type}({scope}): {desc}' : '{type}: {desc}';
      matched = share(scopeN) >= 0.4 ? scopeN : convN;
      if (share(idAt.bracketEnd) >= 0.3) format += ' [{id}]';
      else if (share(idAt.parenEnd) >= 0.3) format += ' ({id})';
      else if (share(idAt.prefix) >= 0.3) format = '{id}: ' + format;
    }
  } else if (share(idAt.prefix) >= 0.4) { format = '{id}: {desc}'; matched = idAt.prefix; }
  else { format = '{desc}'; matched = s.length - convN; }
  return { format, confidence: Math.round(share(matched) * 100) / 100, examples: s.slice(0, 3) };
}

// Branch names -> { pattern, confidence, examples } with {type} {id} {slug}.
function inferBranchPattern(names, bases = []) {
  const n = names.filter(b => b && !bases.includes(b) && !/^(HEAD|main|master|develop|dev|release.*|hotfix)$/.test(b));
  if (n.length < 3) return { pattern: null, confidence: 0, examples: n.slice(0, 3) };
  const re = new RegExp(`^([a-z]+)/(${ID.replace('#\\d+|', '')})[-_](.+)$`, 'i');
  const typed = n.map(b => b.match(re)).filter(Boolean);
  const prefixes = {};
  for (const m of typed) prefixes[m[1].toLowerCase()] = (prefixes[m[1].toLowerCase()] || 0) + 1;
  const top = Object.entries(prefixes).sort((a, b) => b[1] - a[1])[0];
  const slashOnly = n.filter(b => /^[a-z]+\/[\w.-]+$/i.test(b));
  // Branches made for a ticket show where the id goes, even when other branches carry no id.
  if (top && (typed.length / n.length >= 0.5 || (typed.length >= 2 && slashOnly.length / n.length >= 0.5))) {
    const pattern = Object.keys(prefixes).length > 1 ? '{type}/{id}-{slug}' : `${top[0]}/{id}-{slug}`;
    return { pattern, confidence: Math.round(Math.max(typed.length, slashOnly.length) / n.length * 100) / 100, prefixes, examples: typed.map(m => m[0]).slice(0, 3) };
  }
  if (slashOnly.length / n.length >= 0.5) return { pattern: '{type}/{slug}', confidence: Math.round(slashOnly.length / n.length * 100) / 100, examples: n.slice(0, 3) };
  return { pattern: null, confidence: 0, examples: n.slice(0, 3) };
}

// mergesInto: { branchName: [merge commit subjects, newest first] } for each base candidate.
// The base is where feature work lands: merges whose source is not another candidate.
function pickBase(mergesInto) {
  const candidates = Object.keys(mergesInto);
  const source = subj => {
    const m = subj.match(/Merge (?:branch|remote-tracking branch) '([^']+)'/) || subj.match(/Merge pull request #\d+ from [^/\s]+\/(\S+)/);
    return m ? m[1].replace(/^origin\//, '') : null;
  };
  const score = {};
  for (const c of candidates) {
    score[c] = mergesInto[c].map(source).filter(s => s && !candidates.includes(s)).length;
  }
  const ranked = candidates.sort((a, b) => score[b] - score[a]);
  const best = ranked[0];
  if (!best || score[best] === 0) return { base: null, confident: false, score };
  const second = ranked[1];
  return { base: best, confident: !second || score[best] >= 2 * score[second] + 1, score };
}

module.exports = { inferCommitFormat, inferBranchPattern, pickBase };
