'use strict';
// Where Velox may sign in with test accounts: only the developer's own app, on a test host.
// Pure functions; config validation and scripts/app-check.js use them.

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/i;
// A host label that marks a test environment (e.g. staging.example.com, app-dev.example.com, qa1.x.io).
const TEST_LABEL = /^(?:[a-z0-9]+-)*(staging|stage|stag|stg|dev|devel|develop|development|test|tests|testing|tst|qa|qc|uat|sit|acceptance|integration|sandbox|sbx|preview|demo|pre-?prod|non-?prod)\d*(?:-[a-z0-9]+)*$/i;

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return null; }
}

// A hosted test environment: some label other than the top-level domain marks it as one.
function hasTestLabel(host) {
  const labels = String(host || '').toLowerCase().split('.').filter(Boolean);
  if (labels.length < 2) return false;
  return labels.slice(0, -1).some(l => TEST_LABEL.test(l));
}

// May Velox sign in with a test account at this url?
// Local development hosts always; a hosted one only when the developer named it (testHosts) and
// its name marks it as a test environment.
function isTestHost(url, testHosts = []) {
  const h = hostOf(url);
  if (!h) return { ok: false, reason: 'not a valid address' };
  if (LOCAL.test(h) || h.endsWith('.localhost') || h.endsWith('.test')) return { ok: true, reason: 'local development host' };
  const named = testHosts.map(x => (hostOf(x) || String(x)).toLowerCase());
  if (!named.includes(h)) return { ok: false, reason: `${h} is not a local host and not a test server named in velox.json (app.testHosts)` };
  if (!hasTestLabel(h)) return { ok: false, reason: `${h} does not look like a test server (its name has no staging, dev, test, qa or similar part)` };
  return { ok: true, reason: 'test server named by the developer' };
}

// May test account values be read from this file? Only the project's own seed, fixture, example or
// test data, never a real secrets file.
function isTestAccountSource(file) {
  const f = String(file || '').replace(/\\/g, '/');
  if (!f || f.startsWith('/') || f.split('/').includes('..')) return false;
  const base = f.split('/').pop();
  const exampleFile = /\.(example|sample|template|dist)$/i.test(base) || /\.(example|sample)\./i.test(base);
  if (/(^|\/)\.secrets?(\/|$)/i.test(f) || /\.(pem|key)$/i.test(base)) return false;
  if (/^\.env(\..*)?$/i.test(base) && !exampleFile) return false;
  return exampleFile || /(seed|fixture|example|sample|demo|mock|test|e2e|cypress|playwright)/i.test(f);
}

module.exports = { isTestHost, hasTestLabel, isTestAccountSource, hostOf };
