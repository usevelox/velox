'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { evaluate } = require('../lib/policy');
const { DEFAULTS, merge, ConfigError } = require('../lib/config');

const ROOT = '/proj';
function ctx(over = {}, state = {}) {
  const config = merge(DEFAULTS, over);
  return {
    cwd: state.cwd || `${ROOT}/backend`,
    findConfig: () => (state.noConfig ? null : state.broken ? (() => { throw new ConfigError('bad json'); })() : { dir: ROOT, file: `${ROOT}/velox.json`, config }),
    currentBranch: () => (state.branch === undefined ? 'feat/12-thing' : state.branch),
    changedFiles: () => state.changed || [],
  };
}
const PR = { git: { mode: 'pr', base: 'develop', protected: ['main', 'master', 'develop'] } };
const d = (cmd, c) => evaluate(cmd, c).decision;

test('non-git commands are allowed untouched', () => assert.equal(d('ls -la && npm test', ctx(PR)), 'allow'));
test('no velox.json: inert', () => assert.equal(d('git push origin main', ctx(PR, { noConfig: true })), 'allow'));
test('broken config denies writes but not reads', () => {
  assert.equal(d('git push origin feat/x', ctx(PR, { broken: true })), 'deny');
  assert.equal(d('git status', ctx(PR, { broken: true })), 'allow');
});
test('push feature branch allowed', () => assert.equal(d('git push -u origin feat/12-thing', ctx(PR)), 'allow'));
test('push to protected denied', () => assert.equal(d('git push origin develop', ctx(PR)), 'deny'));
test('push HEAD:main denied', () => assert.equal(d('git push origin HEAD:main', ctx(PR)), 'deny'));
test('push +force to protected denied', () => assert.equal(d('git push origin +feat/x:master', ctx(PR)), 'deny'));
test('push refs/heads form denied', () => assert.equal(d('git push origin feat/x:refs/heads/develop', ctx(PR)), 'deny'));
test('bare push on protected denied, on feature allowed', () => {
  assert.equal(d('git push', ctx(PR, { branch: 'develop' })), 'deny');
  assert.equal(d('git push', ctx(PR)), 'allow');
});
test('bare push with unknown branch denied', () => assert.equal(d('git push', ctx(PR, { branch: null })), 'deny'));
test('push --all denied', () => assert.equal(d('git push --all origin', ctx(PR)), 'deny'));
test('delete protected denied', () => assert.equal(d('git push origin --delete develop', ctx(PR)), 'deny'));
test('push tags allowed', () => assert.equal(d('git push origin refs/tags/v1', ctx(PR)), 'allow'));
test('dry-run push allowed', () => assert.equal(d('git push --dry-run origin develop', ctx(PR)), 'allow'));
test('local-only mode denies every push', () => assert.equal(d('git push origin feat/x', ctx({ git: { mode: 'local-only' } })), 'deny'));
test('patch mode denies every push', () => assert.equal(d('git push origin feat/x', ctx({ git: { mode: 'patch' } })), 'deny'));
test('chained cd then push is evaluated', () => assert.equal(d('cd ../frontend && git push origin main', ctx(PR)), 'deny'));
test('git -C form is evaluated', () => assert.equal(d('git -C ../frontend push origin HEAD:develop', ctx(PR)), 'deny'));
test('commit on protected branch denied', () => assert.equal(d('git commit -m "x"', ctx(PR, { branch: 'develop' })), 'deny'));
test('commit on feature branch asks (needsApproval)', () => assert.equal(d('git commit -m "feat(x): y"', ctx(PR)), 'ask'));
test('commit without approval requirement allowed', () =>
  assert.equal(d('git commit -m "x"', ctx({ ...PR, git: { ...PR.git, commit: { needsApproval: false } } })), 'allow'));
test('commit with AI trailer denied', () => {
  assert.equal(d('git commit -m "feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>"', ctx(PR)), 'deny');
  assert.equal(d('git commit -m "feat: x" --trailer "Co-authored-by: Claude Code"', ctx(PR)), 'deny');
  assert.equal(d("git commit -m 'Generated with Claude Code'", ctx(PR)), 'deny');
});
test('AI trailer allowed when project permits it', () =>
  assert.equal(d('git commit -m "x\n\nCo-Authored-By: Claude"', ctx({ ...PR, git: { ...PR.git, commit: { aiAttribution: true, needsApproval: false } } })), 'allow'));
test('add of a secret file denied', () => {
  assert.equal(d('git add .env', ctx(PR)), 'deny');
  assert.equal(d('git add ../.secrets/portal.txt', ctx(PR)), 'deny');
  assert.equal(d('git add src/app.js', ctx(PR)), 'allow');
});
test('add -A with a changed secret denied', () => {
  assert.equal(d('git add -A', ctx(PR, { changed: [`${ROOT}/backend/.env.local`] })), 'deny');
  assert.equal(d('git add .', ctx(PR, { changed: [`${ROOT}/backend/src/a.js`] })), 'allow');
});
test('commit -a with a changed secret denied', () =>
  assert.equal(d('git commit -am "x"', ctx(PR, { changed: [`${ROOT}/backend/.env`] })), 'deny'));
test('merge on protected denied, on feature allowed', () => {
  assert.equal(d('git merge feat/x', ctx(PR, { branch: 'develop' })), 'deny');
  assert.equal(d('git merge develop', ctx(PR)), 'allow');
});
test('pull on protected is allowed', () => assert.equal(d('git pull', ctx(PR, { branch: 'develop' })), 'allow'));
test('branch -D protected denied', () => assert.equal(d('git branch -D develop', ctx(PR)), 'deny'));
test('reads are allowed', () => assert.equal(d('git status && git log --oneline -5 && git diff', ctx(PR, { branch: 'develop' })), 'allow'));
test('quoted segment separators do not split', () => assert.equal(d('git commit -m "a && b"', ctx(PR)), 'ask'));

test('commit -n (--no-verify) is not a dry run', () => assert.equal(d('git commit -n -m "x"', ctx(PR, { branch: 'develop' })), 'deny'));
test('subshell push to protected denied', () => assert.equal(d('(cd ../web && git push origin main)', ctx(PR)), 'deny'));
test('git after then/time/env/command is seen', () => {
  assert.equal(d('if true; then git push origin develop; fi', ctx(PR)), 'deny');
  assert.equal(d('time git push origin develop', ctx(PR)), 'deny');
  assert.equal(d('env GIT_TRACE=1 git push origin develop', ctx(PR)), 'deny');
  assert.equal(d('command git push origin develop', ctx(PR)), 'deny');
});
test('trailer inside a heredoc is caught', () =>
  assert.equal(d('git commit -F - <<EOF\nfeat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>\nEOF', ctx(PR)), 'deny'));
test('secrets match when root is a symlink (realpath)', () => {
  const c = ctx(PR, { changed: ['/real/proj/backend/.env.local'] });
  c.realpath = p => p.replace(/^\/proj/, '/real/proj');
  assert.equal(d('git add -A', c), 'deny');
});

const { validate } = require('../lib/config');
test('config: pull requests default to draft', () => assert.equal(DEFAULTS.git.pr.draft, true));
test('config: git.pr.draft must be boolean', () => {
  assert.equal(validate(merge(DEFAULTS, PR)).length, 0);
  assert.ok(validate(merge(DEFAULTS, { ...PR, git: { ...PR.git, pr: { draft: 'yes' } } })).some(e => e.includes('git.pr.draft')));
});

// Ship pushes with the repo's bound account for that one command, never switching the active one.
const AS = 'GH_TOKEN="$(gh auth token --user someone)" git -c credential.helper= -c "credential.helper=!gh auth git-credential" ';
test('account-bound push of a feature branch allowed', () => assert.equal(d(AS + 'push -u origin feat/12-thing', ctx(PR)), 'allow'));
test('account-bound push to protected denied', () => {
  assert.equal(d(AS + 'push origin develop', ctx(PR)), 'deny');
  assert.equal(d(AS + 'push origin HEAD:main', ctx(PR)), 'deny');
});
test('config: repos[].account must be a login string', () => {
  assert.equal(validate(merge(DEFAULTS, { ...PR, repos: [{ path: 'api', account: 'someone' }] })).length, 0);
  assert.ok(validate(merge(DEFAULTS, { ...PR, repos: [{ path: 'api', account: 42 }] })).some(e => e.includes('account')));
});

test('config: tickets defaults and validation', () => {
  assert.equal(DEFAULTS.tickets.writeBack, 'link');
  assert.equal(validate(merge(DEFAULTS, { ...PR, tickets: { source: 'github', repo: 'org/app' } })).length, 0);
  assert.ok(validate(merge(DEFAULTS, { ...PR, tickets: { source: 'jira' } })).some(e => e.includes('tickets.source')));
  assert.ok(validate(merge(DEFAULTS, { ...PR, tickets: { repo: 'not a slug' } })).some(e => e.includes('tickets.repo')));
  assert.ok(validate(merge(DEFAULTS, { ...PR, tickets: { writeBack: 'loud' } })).some(e => e.includes('writeBack')));
});

const { priority, parseRemote } = require('../lib/github');
test('tickets: priority from labels', () => {
  const L = (...n) => n.map(name => ({ name }));
  assert.equal(priority(L('priority: high')), 1);
  assert.equal(priority(L('P0')), 0);
  assert.equal(priority(L('bug')), 2.5);
  assert.equal(priority(L('priority: low')), 3);
  assert.equal(priority(L('priority: low', 'critical')), 0);
  assert.equal(priority(L('high-impact')), 2.5);
});
test('github: remotes parsed', () => {
  assert.equal(parseRemote('https://user@github.com/org/app.git').slug, 'org/app');
  assert.equal(parseRemote('git@github.com:org/app.git').transport, 'ssh');
  assert.equal(parseRemote('/tmp/remotes/api.git'), null);
});

// Modes: auto and hybrid tasks commit without the prompt; hands-on and unknown branches still ask;
// the hard rules hold in every mode.
const withMode = (mode, state = {}) => ({ ...ctx(PR, state), taskMode: () => mode });
test('modes: hands-on or no task still asks before commit', () => {
  assert.equal(d('git commit -m "x"', withMode('hands-on')), 'ask');
  assert.equal(d('git commit -m "x"', withMode(null)), 'ask');
});
test('modes: auto and hybrid commit without the prompt', () => {
  assert.equal(d('git commit -m "x"', withMode('auto')), 'allow');
  assert.equal(d('git commit -m "x"', withMode('hybrid')), 'allow');
});
test('modes: auto never lifts the hard rules', () => {
  assert.equal(d('git commit -m "x"', withMode('auto', { branch: 'develop' })), 'deny');
  assert.equal(d('git push origin develop', withMode('auto')), 'deny');
  assert.equal(d('git add .env', withMode('auto')), 'deny');
  assert.equal(d('git commit -m "x" -m "Co-Authored-By: Claude <a@b>"', withMode('auto')), 'deny');
});
test('modes: taskModeFor reads the task of the current branch', () => {
  const fs = require('fs'), os = require('os'), p = require('path');
  const { taskModeFor } = require('../lib/config');
  const root = fs.mkdtempSync(p.join(os.tmpdir(), 'velox-mode-'));
  fs.mkdirSync(p.join(root, '.velox/tasks/3-x'), { recursive: true });
  fs.writeFileSync(p.join(root, '.velox/tasks/3-x/task.json'), JSON.stringify({ mode: 'auto', branches: { app: 'feat/3-x' } }));
  assert.equal(taskModeFor(root, 'feat/3-x'), 'auto');
  assert.equal(taskModeFor(root, 'feat/other'), null);
  assert.equal(taskModeFor(root, null), null);
});
test('config: modes and notify validated', () => {
  assert.equal(DEFAULTS.modes.default, 'ask');
  assert.ok(validate(merge(DEFAULTS, { ...PR, modes: { default: 'turbo' } })).some(e => e.includes('modes.default')));
  assert.ok(validate(merge(DEFAULTS, { ...PR, notify: { machine: 'yes' } })).some(e => e.includes('notify.machine')));
});

test('config: browser ticket source with a recipe', () => {
  assert.equal(DEFAULTS.tickets.recipe, '.velox/portal.md');
  assert.equal(validate(merge(DEFAULTS, { ...PR, tickets: { source: 'browser', writeBack: 'status' } })).length, 0);
});

const { inHours, newTickets } = require('../lib/detect');
test('detect: working hours, including overnight windows', () => {
  const s = { days: ['sun', 'mon', 'tue', 'wed', 'thu'], from: '09:00', to: '18:00' };
  assert.equal(inHours(s, new Date(2026, 11, 6, 10, 0)), true);   // Sunday 10:00
  assert.equal(inHours(s, new Date(2026, 11, 6, 18, 0)), false);  // Sunday 18:00, window closed
  assert.equal(inHours(s, new Date(2026, 11, 4, 10, 0)), false);  // Friday
  const night = { days: ['mon'], from: '22:00', to: '06:00' };
  assert.equal(inHours(night, new Date(2026, 11, 7, 23, 0)), true);  // Monday 23:00
  assert.equal(inHours(night, new Date(2026, 11, 8, 5, 0)), true);   // Tuesday 05:00, Monday's night
  assert.equal(inHours(night, new Date(2026, 11, 8, 23, 0)), false); // Tuesday night
});
test('detect: new tickets skip seen ones and existing task folders', () => {
  const t = [{ id: 1 }, { id: 2 }, { id: 'T-7' }, { id: 'T-8' }];
  assert.deepEqual(newTickets(t, ['1'], ['2-thing', 'T-8-x']).map(x => x.id), ['T-7']);
});
test('config: detection schedule validated', () => {
  assert.equal(validate(merge(DEFAULTS, PR)).length, 0);
  assert.ok(validate(merge(DEFAULTS, { ...PR, detection: { schedule: { every: 1 } } })).some(e => e.includes('every')));
  assert.ok(validate(merge(DEFAULTS, { ...PR, detection: { schedule: { days: ['funday'] } } })).some(e => e.includes('days')));
  assert.ok(validate(merge(DEFAULTS, { ...PR, detection: { schedule: { from: '9am' } } })).some(e => e.includes('from')));
});

const { inferCommitFormat, inferBranchPattern, pickBase } = require('../lib/conventions');
test('conventions: commit format learned from history', () => {
  const conv = ['feat(api): add x [#12]', 'fix(ui): y [#13]', 'chore(deps): bump [#14]', 'feat(db): z [#15]', 'fix(api): w [#16]', 'Merge branch x'];
  assert.equal(inferCommitFormat(conv).format, '{type}({scope}): {desc} [{id}]');
  const jira = ['ABC-1: add login', 'ABC-2: fix crash', 'ABC-3 tidy', 'ABC-4: docs', 'ABC-5: more'];
  assert.equal(inferCommitFormat(jira).format, '{id}: {desc}');
  const plain = ['Add login', 'Fix crash', 'Tidy up', 'Docs', 'More stuff'];
  assert.equal(inferCommitFormat(plain).format, '{desc}');
  assert.equal(inferCommitFormat(['one']).format, null);
});
test('conventions: branch pattern learned from branch names', () => {
  assert.equal(inferBranchPattern(['feat/ABC-1-login', 'feat/ABC-2-x', 'feat/ABC-9-y', 'develop']).pattern, 'feat/{id}-{slug}');
  assert.equal(inferBranchPattern(['feat/ABC-1-a', 'fix/ABC-2-b', 'feat/ABC-3-c']).pattern, '{type}/{id}-{slug}');
  assert.equal(inferBranchPattern(['feat/1-a', 'feat/2-b', 'feat/3-c']).pattern, 'feat/{id}-{slug}');
  assert.equal(inferBranchPattern(['a', 'b']).pattern, null);
  // Mixed: some branches carry a ticket id, others only a slug; the id-bearing ones show the form.
  assert.equal(inferBranchPattern(['feat/ABC-1-a', 'feat/XY-2-b', 'feat/tidy-up', 'feat/more-things', 'feat/other']).pattern, 'feat/{id}-{slug}');
});
test('conventions: base is where feature merges land', () => {
  const r = pickBase({
    develop: ["Merge branch 'feat/ABC-1-x' into develop", 'Merge pull request #9 from org/feat/ABC-2-y', "Merge branch 'fix/ABC-3' into develop"],
    master: ["Merge branch 'develop' into master", "Merge branch 'develop' into master"],
  });
  assert.equal(r.base, 'develop'); assert.equal(r.confident, true);
  assert.equal(pickBase({ main: [] }).base, null);
});

const { isTestHost, isTestAccountSource } = require('../lib/apptest');
test('test accounts: only local hosts and named test servers', () => {
  for (const u of ['http://localhost:3000', 'http://127.0.0.1:5000/login', 'http://[::1]:8080', 'http://app.localhost', 'https://shop.test'])
    assert.equal(isTestHost(u).ok, true, u);
  assert.equal(isTestHost('https://staging.example.com', []).ok, false, 'not named');
  assert.equal(isTestHost('https://staging.example.com', ['staging.example.com']).ok, true);
  assert.equal(isTestHost('https://app-dev.example.com/x', ['https://app-dev.example.com']).ok, true);
  assert.equal(isTestHost('https://qa2.example.io', ['qa2.example.io']).ok, true);
  assert.equal(isTestHost('https://portal.example.com', ['portal.example.com']).ok, false, 'named but no test label');
  assert.equal(isTestHost('https://example.dev', ['example.dev']).ok, false, 'a .dev top-level domain does not count');
  assert.equal(isTestHost('https://developer.example.com', ['developer.example.com']).ok, false);
  assert.equal(isTestHost('not a url').ok, false);
});
test('test accounts: values come only from seed, fixture or example files', () => {
  for (const f of ['db/seed.sql', 'test/fixtures/users.json', '.env.example', 'config/appsettings.Development.example.json', 'e2e/users.ts', 'docs/demo-users.md'])
    assert.equal(isTestAccountSource(f), true, f);
  for (const f of ['.secrets/users.json', '.env', '.env.local', 'config/prod.json', '/etc/passwd', '../other/seed.sql', 'certs/test.key'])
    assert.equal(isTestAccountSource(f), false, f);
});
test('config: app block validated', () => {
  const { validate, DEFAULTS } = require('../lib/config');
  const base = JSON.parse(JSON.stringify(DEFAULTS));
  base.repos = [{ name: 'web', path: 'web', verbs: {} }];
  assert.deepEqual(validate({ ...base, app: { repo: 'web', url: 'http://localhost:3000', testHosts: ['staging.example.com'], accounts: [{ role: 'admin', from: 'db/seed.sql' }] } }).filter(e => e.startsWith('app')), []);
  const bad = validate({ ...base, app: { repo: 'x', url: 'nope', testHosts: ['portal.example.com'], accounts: [{ role: 'admin', from: '.secrets/a.json', password: 'p' }] } }).filter(e => e.startsWith('app'));
  assert.equal(bad.length, 5, bad.join('\n'));
});

const { startedOption } = require('../lib/github');
test('github board: the "in progress" status is found by name', () => {
  assert.equal(startedOption([{ name: 'Todo' }, { name: 'In Progress' }, { name: 'Done' }]).name, 'In Progress');
  assert.equal(startedOption(['Backlog', 'Doing', 'Done']).name, 'Doing');
  assert.equal(startedOption(['Backlog', 'Work in progress', 'Done']).name, 'Work in progress');
  assert.equal(startedOption(['Todo', 'Done']), null);
});

test('commit approval: a plain question with files, repo, branch and message', () => {
  const c = { ...ctx(PR), stagedFiles: () => ['a.cs', 'b.cs', 'c.cs'], repoRoot: () => '/proj/backend' };
  const r = evaluate('git -C backend commit -m "feat(campaigns): add email channel"', c);
  assert.equal(r.decision, 'ask');
  assert.equal(r.reasons[0], 'Commit 3 files in backend on branch feat/12-thing with the message "feat(campaigns): add email channel"? You chose to approve every commit in this project.');
  const f = evaluate('git commit -F .velox/tasks/12/commit-backend.txt', { ...c, readFile: () => 'fix(x): one\n\nbody' });
  assert.match(f.reasons[0], /^Commit 3 files .* "fix\(x\): one"\?/);
  const h = evaluate("git add -- a.cs && git commit -F - <<'EOF'\nfeat(y): two\n\nbody\nEOF", c);
  assert.match(h.reasons[0], /^Commit the files this command stages .* "feat\(y\): two"\?/);
});
test('commit: AI attribution in a message file or here-document is refused too', () => {
  const c = { ...ctx(PR), readFile: () => 'feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>' };
  assert.equal(d('git commit -F msg.txt', c), 'deny');
  assert.equal(d("git commit -F - <<'EOF'\nfeat: x\n\nCo-Authored-By: Claude Opus <noreply@anthropic.com>\nEOF", ctx(PR)), 'deny');
});

const { startOrder, servicesForRepos, parseReady, validateServices } = require('../lib/services');
test('services: start order follows needs, only what is wanted', () => {
  const sv = [
    { name: 'web', repo: 'ui', start: 'pnpm dev', ready: 'http://localhost:3000', needs: ['api'] },
    { name: 'api', repo: 'be', start: 'dotnet run', ready: 'http://localhost:5000', needs: ['db'] },
    { name: 'db', repo: 'be', start: 'docker compose up -d', stop: 'docker compose stop', ready: 'tcp://localhost:5432' },
  ];
  assert.deepEqual(startOrder(sv, ['web']).map(s => s.name), ['db', 'api', 'web']);
  assert.deepEqual(startOrder(sv, servicesForRepos(sv, ['be'])).map(s => s.name), ['db', 'api']);
  assert.throws(() => startOrder([{ name: 'a', needs: ['b'] }, { name: 'b', needs: ['a'] }], ['a']), /circle/);
  assert.deepEqual(validateServices(sv, ['ui', 'be']), []);
  assert.equal(parseReady('tcp://localhost:5432').kind, 'tcp');
  assert.equal(parseReady('https://localhost:7002').port, 7002);
  const bad = validateServices([{ name: 'x', start: 'run', ready: 'https://staging.example.com' }, { name: 'x', ready: 'nope' }], []);
  assert.equal(bad.length, 4, bad.join('\n'));
});

// --- helpers: effort memory and cost estimate ---
const tuning = require('../lib/tuning');
const cost = require('../lib/cost');

test('tuning: defaults and raise', () => {
  assert.equal(tuning.startFor({}, 'builder'), 'medium');
  assert.equal(tuning.startFor({}, 'runner'), 'low');
  assert.equal(tuning.raise('medium'), 'high');
  assert.equal(tuning.raise('max'), 'max');
  assert.throws(() => tuning.startFor({}, 'nobody'));
  assert.throws(() => tuning.raise('huge'));
});

test('tuning: two raises in three runs move the start up, five calm runs move it back', () => {
  let s = {};
  const run = (final, start) => { const r = tuning.record(s, 'builder', { task: 't', start: start || tuning.startFor(s, 'builder'), final }); s = r.state; return r; };
  run('high'); run('medium');
  const up = run('xhigh');
  assert.equal(up.changed, true);
  assert.equal(up.start, 'high');
  assert.match(up.reason, /2 of the last 3/);
  for (let i = 0; i < 4; i++) assert.equal(run('high').changed, false);
  const down = run('high');
  assert.equal(down.start, 'medium');
  assert.equal(down.changed, true);
  // never below the helper's default
  for (let i = 0; i < 5; i++) assert.equal(run('medium').start, 'medium');
});

test('tuning: a learned start stops at xhigh', () => {
  let s = { helpers: { builder: { start: 'xhigh', runs: [] } } };
  for (let i = 0; i < 3; i++) s = tuning.record(s, 'builder', { task: 't', start: 'xhigh', final: 'max' }).state;
  assert.equal(tuning.startFor(s, 'builder'), 'xhigh');
});

test('cost: project key, dedupe, window and shares', () => {
  assert.equal(cost.projectKey('/Users/me/my-app.v2'), '-Users-me-my-app-v2');
  const line = (id, at, u) => JSON.stringify({ type: 'assistant', timestamp: at, message: { id, usage: u } });
  const u = { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 10000, output_tokens: 200 };
  const rows = [
    { who: 'main conversation', line: line('a', '2026-12-09T10:00:00Z', u) },
    { who: 'main conversation', line: line('a', '2026-12-09T10:00:00Z', u) }, // same reply, logged twice
    { who: 'builder', line: line('b', '2026-12-09T11:00:00Z', u) },
    { who: 'builder', line: line('c', '2026-12-08T11:00:00Z', u) }, // before the task
    { who: 'builder', line: 'not json' },
  ];
  const s = cost.summarize(rows, Date.parse('2026-12-09T00:00:00Z'));
  assert.equal(s.total.cacheRead, 20000);
  assert.deepEqual(s.parts.map(p => [p.who, p.share]), [['main conversation', 50], ['builder', 50]]);
  assert.match(cost.sentence(s), /20k re-read from cache.*main conversation 50%, builder 50%/);
  assert.match(cost.sentence(cost.summarize([], 0)), /No token usage/);
});

// ---- Velox was called Flux: moving a project to the new names ----
const migrate = require('../lib/migrate');
const { findConfig } = require('../lib/config');
const { execFileSync } = require('child_process');
const mfs = require('fs'), mos = require('os'), mp = require('path');

function legacyProject() {
  const dir = mfs.realpathSync(mfs.mkdtempSync(mp.join(mos.tmpdir(), 'velox-mig-')));
  mfs.mkdirSync(mp.join(dir, 'api'));
  execFileSync('git', ['init', '-q', mp.join(dir, 'api')]);
  mfs.appendFileSync(mp.join(dir, 'api/.git/info/exclude'), '.flux/\nflux.json\n');
  mfs.writeFileSync(mp.join(dir, 'flux.json'), JSON.stringify({ project: { name: 'Shop' }, repos: [{ name: 'api', path: 'api' }],
    git: { mode: 'pr', base: 'develop', protected: ['develop'] }, tickets: { source: 'browser', recipe: '.flux/portal.md' } }, null, 2));
  mfs.mkdirSync(mp.join(dir, '.flux/tasks/7-x'), { recursive: true });
  mfs.writeFileSync(mp.join(dir, '.flux/tasks/7-x/task.json'), '{}');
  mfs.writeFileSync(mp.join(dir, '.flux/portal.md'), '# recipe');
  return dir;
}
const real = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...o });

test('migrate: the git guard stays on in a project not yet moved', () => {
  const dir = legacyProject();
  const found = findConfig(mp.join(dir, 'api'));
  assert.equal(found.legacy, true);
  const c = { cwd: mp.join(dir, 'api'), findConfig, currentBranch: () => 'feat/1-x', changedFiles: () => [] };
  assert.equal(d('git push origin develop', c), 'deny');
});

test('migrate: moves config, task folder, recipe path and exclude lines', () => {
  const dir = legacyProject();
  assert.equal(migrate.findLegacy(mp.join(dir, 'api')), dir);
  const res = migrate.migrateFrom(mp.join(dir, 'api'), { platform: 'linux', run: (c, a, o) => (c === 'crontab' ? '' : real(c, a, o)) });
  assert.equal(res.dir, dir);
  assert.ok(!mfs.existsSync(mp.join(dir, 'flux.json')) && !mfs.existsSync(mp.join(dir, '.flux')));
  assert.ok(mfs.existsSync(mp.join(dir, '.velox/tasks/7-x/task.json')));
  const cfg = findConfig(dir);
  assert.equal(cfg.legacy, undefined);
  assert.equal(cfg.config.tickets.recipe, '.velox/portal.md');
  const ex = mfs.readFileSync(mp.join(dir, 'api/.git/info/exclude'), 'utf8');
  assert.match(ex, /^\.velox\/$/m); assert.match(ex, /^velox\.json$/m); assert.match(ex, /^\.flux\/$/m);
  assert.equal(res.lines.length, 3);
  // a second run finds nothing to move
  assert.equal(migrate.migrateFrom(dir, { platform: 'linux', run: real }), null);
});

test('migrate: all or nothing when Velox files already exist', () => {
  const dir = legacyProject();
  mfs.mkdirSync(mp.join(dir, '.velox'));
  const lines = migrate.migrateProject(dir, { platform: 'linux', run: (c, a, o) => (c === 'crontab' ? '' : real(c, a, o)) });
  assert.equal(lines.length, 1); assert.match(lines[0], /^Not moved: \.velox already exists/);
  assert.ok(mfs.existsSync(mp.join(dir, 'flux.json')) && mfs.existsSync(mp.join(dir, '.flux/portal.md')), 'nothing moved');
  assert.ok(!mfs.existsSync(mp.join(dir, 'velox.json')));
});

test('migrate: never renames old files a repo tracks', () => {
  const dir = legacyProject();
  real('git', ['init', '-q', dir]);
  real('git', ['-C', dir, 'add', 'flux.json']);
  const lines = migrate.migrateProject(dir, { platform: 'linux', run: (c, a, o) => (c === 'crontab' ? '' : real(c, a, o)) });
  assert.match(lines[0], /^Not moved: flux\.json is committed/);
  assert.ok(mfs.existsSync(mp.join(dir, 'flux.json')) && mfs.existsSync(mp.join(dir, '.flux')));
});

test('migrate: scripts load through the migrating loader, the guard does not move files', () => {
  const dir = legacyProject();
  const { findProject } = require('../lib/config');
  findConfig(dir); // the guard's loader
  assert.ok(mfs.existsSync(mp.join(dir, 'flux.json')));
  const found = findProject(dir);
  assert.equal(found.file, mp.join(dir, 'velox.json'));
  assert.ok(found.moved.lines.some(l => /Moved \.flux\/ to \.velox\//.test(l)));
});

test('migrate: replaces the old background check on macOS', () => {
  const dir = legacyProject();
  const home = mfs.mkdtempSync(mp.join(mos.tmpdir(), 'velox-home-'));
  const plist = mp.join(home, 'Library/LaunchAgents', `com.useflux.flux.detect.${migrate.scheduleId(dir, 'Shop')}.plist`);
  mfs.mkdirSync(mp.dirname(plist), { recursive: true }); mfs.writeFileSync(plist, '<plist/>');
  mfs.mkdirSync(mp.join(dir, '.flux/detect')); mfs.writeFileSync(mp.join(dir, '.flux/detect/launcher.js'), '// old');
  const calls = [], installed = [];
  const lines = migrate.migrateProject(dir, { platform: 'darwin', home, run: (c, a, o) => (c === 'git' ? real(c, a, o) : calls.push(c)), installSchedule: x => installed.push(x) });
  assert.ok(!mfs.existsSync(plist));
  assert.deepEqual(calls, ['launchctl']);
  assert.deepEqual(installed, [dir]);
  assert.ok(!mfs.existsSync(mp.join(dir, '.velox/detect/launcher.js')), 'stale launcher removed');
  assert.ok(lines.includes('Moved the background ticket check to Velox.'));
});

test('migrate: exclude lines are added once and only where the old ones are', () => {
  const f = mp.join(mfs.mkdtempSync(mp.join(mos.tmpdir(), 'velox-ex-')), 'exclude');
  mfs.writeFileSync(f, '# git\n.flux/');
  assert.equal(migrate.updateExclude(f), true);
  assert.equal(mfs.readFileSync(f, 'utf8'), '# git\n.flux/\n.velox/\n');
  assert.equal(migrate.updateExclude(f), false);
  mfs.writeFileSync(f, 'node_modules/\n');
  assert.equal(migrate.updateExclude(f), false);
});

// ---- signing in with a login from the project's secrets files ----
const logins = require('../lib/logins');
const { signInQuestion } = require('../lib/policy');

test('logins: reads JSON, dotenv, YAML-like and headed text', () => {
  const keys = (t, f) => logins.readEntries(t, f).map(e => `${e.key}=${e.value}`);
  assert.deepEqual(keys('{"staging":{"admin":{"email":"a@x.test","password":"p"}}}', 'a.json'), ['staging > admin > email=a@x.test', 'staging > admin > password=p']);
  assert.deepEqual(keys('# note\nexport ADMIN_EMAIL="a@x.test"\nADMIN_PASSWORD=p=1:2\n', '.env'), ['ADMIN_EMAIL=a@x.test', 'ADMIN_PASSWORD=p=1:2']);
  assert.deepEqual(keys('staging:\n  admin:\n    email: a\n    password: p\n  agent:\n    password: q\n', 'a.yml'), ['staging > admin > email=a', 'staging > admin > password=p', 'staging > agent > password=q']);
  assert.deepEqual(keys('## Staging\n- **Email:** a\n- Password: `p`\n', 'a.md'), ['Staging > Email=a', 'Staging > Password=p']);
});

test('logins: describing a file gives names and hosts, never values', () => {
  const t = JSON.stringify({ url: 'https://staging.example.com/login?k=s3cret', email: 'a@x.test', password: 's3cret', apiKey: 's3cret' });
  const out = logins.describe(logins.readEntries(t, 'a.json'));
  assert.deepEqual(out.map(f => f.key), ['url', 'email', 'password']);
  assert.equal(out[0].host, 'staging.example.com');
  assert.ok(!/s3cret|a@x\.test/.test(JSON.stringify(out)));
  assert.deepEqual(logins.describe(logins.readEntries('API_KEY=abc', '.env')), []);
});

test('logins: only test hosts, only files in the project, nothing marked live', () => {
  const dir = mfs.realpathSync(mfs.mkdtempSync(mp.join(mos.tmpdir(), 'velox-log-')));
  mfs.mkdirSync(mp.join(dir, '.secrets')); mfs.writeFileSync(mp.join(dir, '.secrets/a.env'), 'U_EMAIL=a\nU_PASSWORD=p\n');
  const job = { project: dir, address: 'https://staging.example.com/login', file: '.secrets/a.env', user: 'U_EMAIL', password: 'U_PASSWORD' };
  assert.equal(logins.checkSignIn(job), null);
  assert.equal(logins.checkSignIn({ ...job, address: 'http://localhost:3000' }), null);
  assert.match(logins.checkSignIn({ ...job, address: 'https://app.example.com' }), /not a local or test address/);
  assert.match(logins.checkSignIn({ ...job, password: 'PROD_PASSWORD' }), /live or production/);
  assert.match(logins.checkSignIn({ ...job, file: '../x.env' }), /not found|outside/);
  assert.deepEqual(logins.findLogins(dir, []).map(l => l.file), ['.secrets/a.env']);
  assert.throws(() => logins.readLogin({ ...job, password: 'NOPE' }), /"NOPE" is not in/);
});

test('sign-in: the guard always asks, names the server and the login, and wants the command alone', () => {
  const go = 'node "/p/scripts/sign-in.js" go "/my app" --at "https://staging.example.com/login" --file ".secrets/a.md" --user "Admin > Email" --password "Admin > Password"';
  const q = signInQuestion(go);
  assert.equal(q.decision, 'ask');
  assert.match(q.reason, /staging\.example\.com.*\.secrets\/a\.md.*Admin > Password/);
  assert.equal(signInQuestion(`${go} && git push`).decision, 'deny');
  assert.equal(signInQuestion('node /p/scripts/sign-in.js look /app'), null);
  assert.equal(signInQuestion('git status'), null);
});

const secretText = require('../lib/secret-text');
const RTF = String.raw`{\rtf1\ansi\ansicpg1252{\fonttbl\f0\fswiss Helvetica;}{\*\expandedcolortbl;;}
\f0\b Agent console / Admin\b0 \
{\field{\*\fldinst{HYPERLINK "https://shop-stg.example.com/login"}}{\fldrslt https://shop-stg.example.com/login}}\
Email: admin@example.test\
Password: Zx9\'e9\{1\}\\\u8364 ?\
\
Zanzibar\
Username: bob\
Password:\
sunshine\
\
Production admin\
root@example.test / Qwe123}`;

test('secret text: rich text becomes lines, and the outline shows no value', () => {
  const t = secretText.toText(Buffer.from(RTF), 'a.rtf');
  assert.equal(t.split('\n')[3], 'Password: Zx9é{1}\\€');
  const o = secretText.outline(t);
  assert.deepEqual(o.slice(0, 4), ['Agent console / Admin', '<address shop-stg.example.com>', 'Email: <email>', 'Password: <hidden>']);
  assert.ok(!/Zx9|sunshine|Qwe|bob|Zanzibar|@/.test(o.join('\n')), o.join('\n'));
  // unlabelled passwords, even ones made of label words
  assert.deepEqual(secretText.outline('admin@example.test\nadmin\n\nlogin admin pass admin\nPassword:secret'), ['<email>', '<hidden>', '', 'login admin pass <hidden>', 'Password: <hidden>']);
  assert.match(secretText.toText(Buffer.from('<p>Email: a@x.test<br>Password: a&amp;b</p>'), 'a.html'), /Password: a&b/);
  assert.throws(() => secretText.toText(Buffer.from('PK\x03\x04zip'), 'a.docx'), /cannot be read/);
});

test('logins: rich text gives fields by section, and lines can be pointed at', () => {
  const dir = mfs.realpathSync(mfs.mkdtempSync(mp.join(mos.tmpdir(), 'velox-rtf-')));
  mfs.mkdirSync(mp.join(dir, '.secrets')); mfs.writeFileSync(mp.join(dir, '.secrets/a.rtf'), RTF);
  const [f] = logins.findLogins(dir, []);
  assert.deepEqual(f.fields.map(x => x.key), ['Agent console / Admin > address', 'Agent console / Admin > Email', 'Agent console / Admin > Password', 'section at line 6 > Username', 'section at line 6 > Password', 'Production admin > Email', 'Production admin > Password']);
  assert.ok(!/Zx9|sunshine|Qwe|bob|Zanzibar|@/.test(JSON.stringify(f)));
  const read = (user, password) => logins.readLogin({ project: dir, file: '.secrets/a.rtf', user, password });
  assert.deepEqual(read('Agent console / Admin > Email', 'Agent console / Admin > Password'), { user: 'admin@example.test', password: 'Zx9é{1}\\€' });
  assert.deepEqual(read('line 7 word 2', 'line 9'), { user: 'bob', password: 'sunshine' });
  assert.throws(() => read('line 12 word 1', 'line 12 word 3'), /live or production/);
  assert.throws(() => read(null, 'line 99'), /nothing at/);
});

test('logins: reads unlabelled lines, "Admin <link>" and "email password"', () => {
  const t = 'Admin https://shop-stg.example.com/login\nAgent - https://agent-stg.example.com\n\nAgent console / Admin\nadmin@example.test Zx9!\n\nAgent\na@example.test | q:w\nhello@example.test for any help';
  const e = logins.readEntries(t, 'a.rtf');
  assert.deepEqual(e.slice(0, 2).map(x => x.key), ['Admin address', 'Agent address']);
  assert.deepEqual(e.slice(2).map(x => `${x.key}=${x.value}`), ['Agent console / Admin > Email=admin@example.test', 'Agent console / Admin > Password=Zx9!', 'Agent > Email=a@example.test', 'Agent > Password=q:w']);
  assert.match(logins.checkSignIn({ project: '/', address: 'https://shop-stg.example.com', file: 'x', password: 'Production admin > Password' }), /live or production/);
});

test('test server names: common short forms count, live ones do not', () => {
  const { hasTestLabel } = require('../lib/apptest');
  for (const h of ['shop-manage-stg.example.com', 'stg.example.com', 'app-preprod.example.com', 'uat2.example.com', 'demo.example.com']) assert.ok(hasTestLabel(h), h);
  for (const h of ['shop-manage.example.com', 'app-prod.example.com', 'prod.example.com', 'postgres.example.com', 'latest.example.com', 'example.dev']) assert.ok(!hasTestLabel(h), h);
});

// ---- review rounds ----
const reviews = require('../lib/reviews');
const { newReturned } = require('../lib/detect');
const person = (login, type = 'User') => ({ login, __typename: type });
const note = (id, login, body, at = '2026-12-10T10:00:00Z') => ({ databaseId: id, body, url: `u${id}`, createdAt: at, author: person(login) });
const thread = (comments, over = {}) => ({ isResolved: false, isOutdated: false, path: 'src/a.js', line: 4, comments: { nodes: comments }, ...over });
const review = (id, login, state, body = '', threads = 0) => ({ databaseId: id, state, body, url: `r${id}`, submittedAt: '2026-12-10T09:00:00Z', author: person(login), comments: { totalCount: threads } });
const asPr = (threads = [], rs = [], comments = []) => ({ reviewThreads: { nodes: threads }, reviews: { nodes: rs }, comments: { nodes: comments } });

test('reviews: pull request links come from the log once each', () => {
  assert.deepEqual(reviews.prLinks('PR https://github.com/o/r/pull/7 and (https://github.com/o/r/pull/7), https://github.com/o/api.x/pull/12.').map(p => `${p.slug}#${p.number}`), ['o/r#7', 'o/api.x#12']);
});

test('reviews: only comments still waiting for an answer', () => {
  const pr = asPr([
    thread([note(1, 'rev', 'rename this')]),
    thread([note(2, 'rev', 'why?'), note(3, 'me', 'because')]),                 // the developer answered last
    thread([note(4, 'rev', 'a'), note(5, 'ME', 'b'), note(6, 'rev', 'still no')]), // the reviewer came back
    thread([note(7, 'rev', 'old')], { isResolved: true }),
  ], [review(20, 'rev', 'CHANGES_REQUESTED', '', 2), review(21, 'rev', 'COMMENTED', 'Please add tests'), review(22, 'rev', 'PENDING', 'draft')],
  [note(30, 'me', 'ready'), note(31, 'rev', 'ping')]);
  assert.deepEqual(reviews.newItems(pr, { me: 'me' }).map(i => i.key).sort(), ['c:31', 'r:21', 't:1', 't:6']);
  assert.deepEqual(reviews.newItems(pr, { me: 'me', handled: ['t:1', 'r:21', 'c:31'] }).map(i => i.key), ['t:6']);
  const again = reviews.newItems(pr, { me: 'me' }).find(i => i.key === 't:6');
  assert.equal(again.replyTo, 4); assert.deepEqual(again.earlier, ['rev: a', 'ME: b']);
  // the developer's own notes, but never what Velox posted
  assert.deepEqual(reviews.newItems(pr, { me: 'me', own: true, posted: [3] }).map(i => i.key).sort(), ['c:30', 'c:31', 'r:21', 't:1', 't:6']);
});

test('reviews: sent back needs a person asking for something', () => {
  const items = (...a) => reviews.newItems(asPr(...a), { me: 'me' });
  assert.equal(reviews.sentBack(items([], [review(1, 'rev', 'CHANGES_REQUESTED')])), true);
  assert.equal(reviews.sentBack(items([], [review(1, 'rev', 'APPROVED', 'nice')])), false);
  assert.equal(reviews.sentBack(items([], [], [{ ...note(1, 'ci'), author: person('ci', 'Bot') }])), false);
  assert.equal(reviews.sentBack([]), false);
});

test('reviews: rounds count up, and an unfinished one is resumed', () => {
  const f = { 'review-1.md': 'Status: done', 'review-2.md': '# R\nStatus: approved\n', 'review-10.md': 'Status: done' };
  assert.deepEqual(reviews.round([], () => ''), { number: 1, status: null });
  assert.deepEqual(reviews.round(['review-1.md', 'review-1.json', 'log.md'], x => f[x]), { number: 2, status: null });
  assert.deepEqual(reviews.round(['review-1.md', 'review-2.md'], x => f[x]), { number: 2, status: 'approved' });
  assert.deepEqual(reviews.round(['review-10.md', 'review-2.md'], x => f[x]), { number: 11, status: null });
});

test('reviews: replies need a key and never name the tool', () => {
  assert.equal(reviews.replyProblem({ key: 't:1', text: 'Done in abc123.' }), null);
  assert.equal(reviews.replyProblem({ key: 't:1', text: '' }), null);
  assert.match(reviews.replyProblem({ text: 'x' }), /key/);
  assert.match(reviews.replyProblem({ key: 'c:1', text: 'Velox fixed it' }), /names Velox/);
  assert.equal(reviews.conversationText({ text: '\nPlease add tests\nmore' }, 'Added.'), '> Please add tests\n\nAdded.');
});

test('detection: a return is announced once, and again after a newer comment', () => {
  const now = [{ id: '7-x', latest: 'b' }, { id: '8-y', latest: 'a' }];
  assert.deepEqual(newReturned(now, { '8-y': 'a', '7-x': 'a' }).map(r => r.id), ['7-x']);
  assert.deepEqual(newReturned(now).map(r => r.id), ['7-x', '8-y']);
  assert.deepEqual(newReturned([], { '7-x': 'a' }), []);
});

test('status: a review round reopens a complete task', () => {
  const dir = mfs.realpathSync(mfs.mkdtempSync(mp.join(mos.tmpdir(), 'velox-st-')));
  const t = mp.join(dir, '.velox/tasks/7-x'); mfs.mkdirSync(t, { recursive: true }); mfs.mkdirSync(mp.join(dir, '.velox/detect'));
  mfs.writeFileSync(mp.join(dir, 'velox.json'), JSON.stringify({ project: { name: 'P' }, repos: [{ name: 'a', path: '.' }] }));
  mfs.writeFileSync(mp.join(t, 'log.md'), '# Log\n\n## 2026-12-10 10:00 Report — done\n- https://github.com/o/r/pull/7\n- Task complete.\n');
  const st = () => JSON.parse(execFileSync(process.execPath, [mp.join(__dirname, '../scripts/status.js'), dir, '--json'], { encoding: 'utf8' })).tasks[0];
  assert.equal(st().group, 'done');
  mfs.writeFileSync(mp.join(dir, '.velox/detect/seen.json'), JSON.stringify({ ids: [], returned: { '7-x': 'a' } }));
  assert.match(st().next, /sent back by the reviewer/);
  mfs.writeFileSync(mp.join(t, 'review-1.md'), 'Status: waiting for approval\n'); assert.equal(st().group, 'waiting');
  mfs.writeFileSync(mp.join(t, 'review-1.md'), 'Status: approved\n'); assert.match(st().next, /finish review round 1/);
  const old = new Date(Date.now() - 60000); mfs.utimesSync(mp.join(dir, '.velox/detect/seen.json'), old, old);
  mfs.writeFileSync(mp.join(t, 'review-1.md'), 'Status: done\n'); assert.equal(st().group, 'done');
});
