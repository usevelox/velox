'use strict';
// What a reviewer wrote on a pull request, reduced to the comments that still need an answer.
// Pure functions; scripts/reviews-github.js fetches and posts.

const PR_LINK = /https:\/\/([^\s\/)`>]+)\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/g;

// Pull request links in a task's log, once each: [{ url, host, slug, number }]
function prLinks(text) {
  const out = new Map();
  for (const m of String(text || '').matchAll(PR_LINK)) out.set(m[0], { url: m[0], host: m[1], slug: m[2], number: Number(m[3]) });
  return [...out.values()];
}

const isBot = a => !a || a.__typename === 'Bot' || /\[bot\]$/i.test(a.login || '');
const who = a => (a && a.login) || 'ghost';

// Items that need attention, oldest first. me: the developer's login; handled: keys already dealt with;
// posted: ids of comments Velox posted; own: also take the developer's own notes to themselves.
// key is stable and names the newest comment, so a reviewer's follow-up in a thread is a new item.
function newItems(pr, { me, handled = [], posted = [], own = false } = {}) {
  const done = new Set(handled.map(String)), ours = new Set(posted.map(String));
  const mine = c => ours.has(String(c.databaseId)) || (!own && who(c.author).toLowerCase() === String(me || '').toLowerCase());
  const items = [];
  for (const t of (pr.reviewThreads || {}).nodes || []) {
    const cs = t.comments.nodes, newest = cs[cs.length - 1];
    if (!newest || t.isResolved || mine(newest)) continue;
    items.push({ key: `t:${newest.databaseId}`, kind: 'thread', replyTo: cs[0].databaseId, file: t.path, line: t.line || t.originalLine || null, outdated: !!t.isOutdated,
      author: who(newest.author), bot: isBot(newest.author), at: newest.createdAt, url: newest.url, text: (newest.body || '').trim(),
      ...(cs.length > 1 ? { earlier: cs.slice(0, -1).map(c => `${who(c.author)}: ${(c.body || '').trim()}`) } : {}) });
  }
  for (const r of (pr.reviews || {}).nodes || []) {
    const text = (r.body || '').trim();
    if (mine(r) || !['CHANGES_REQUESTED', 'COMMENTED', 'APPROVED'].includes(r.state)) continue;
    // A review without words only carries its threads, except a bare "changes requested".
    if (!text && !(r.state === 'CHANGES_REQUESTED' && !((r.comments || {}).totalCount))) continue;
    items.push({ key: `r:${r.databaseId}`, kind: 'review', verdict: r.state.toLowerCase().replace('_', ' '), author: who(r.author), bot: isBot(r.author), at: r.submittedAt, url: r.url, text });
  }
  for (const c of (pr.comments || {}).nodes || []) {
    if (mine(c)) continue;
    items.push({ key: `c:${c.databaseId}`, kind: 'comment', author: who(c.author), bot: isBot(c.author), at: c.createdAt, url: c.url, text: (c.body || '').trim() });
  }
  return items.filter(i => !done.has(i.key)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

// Sent back = a person left something to act on. Approvals and bots alone are not.
const sentBack = items => items.some(i => !i.bot && i.verdict !== 'approved');

// The round the task is in: the last review file while it is unfinished, else the next number.
function round(files, readFile) {
  const nums = files.map(f => (f.match(/^review-(\d+)\.md$/) || [])[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
  const last = nums[nums.length - 1];
  if (!last) return { number: 1, status: null };
  const status = ((readFile(`review-${last}.md`).match(/^Status: *(.+)$/m) || [])[1] || '').trim();
  return /^done/i.test(status) ? { number: last + 1, status: null } : { number: last, status };
}

// A reply's problem, or null. Nothing teammates read names the tool (docs/visibility.md).
function replyProblem(reply) {
  if (!reply || !/^[trc]:\d+$/.test(reply.key || '')) return 'a reply needs the key of the comment it answers';
  if (/\bvelox\b/i.test(reply.text || '')) return `the reply to ${reply.key} names Velox; write it in the developer's voice`;
  return null;
}

// Replies to a review's summary or a general comment go to the conversation, under a short quote.
function conversationText(item, text) {
  const first = (item.text || '').split('\n').find(l => l.trim()) || '';
  return first ? `> ${first.trim().slice(0, 140)}${first.trim().length > 140 ? '…' : ''}\n\n${text}` : text;
}

module.exports = { prLinks, newItems, sentBack, round, replyProblem, conversationText };
