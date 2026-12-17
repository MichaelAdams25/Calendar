// Tests for src/updateCheck.js ("a new version is available"), with a fake GitHub.
//   node tools/test-updates.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createUpdates, compareVersions, fromRelease, cleanDownload, CHECK_EVERY_MS } = require('../src/updateCheck');

let failed = 0, passed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error(`FAIL: ${name}`); }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daystar-updates-'));
let n = 0;
const freshFile = () => path.join(dir, `updates-${++n}.json`);

// A fake GitHub: answers with `reply` and counts requests.
function fakeGitHub(reply) {
  const fake = async (url, opts) => {
    fake.calls.push({ url, opts });
    const r = typeof reply === 'function' ? reply() : reply;
    if (r instanceof Error) throw r;
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
  };
  fake.calls = [];
  return fake;
}
const release = (tag, extra = {}) => ({ status: 200, body: { tag_name: tag, name: `Daystar Calendar ${tag}`, html_url: `https://github.com/MichaelAdams25/Calendar/releases/tag/${tag}`, published_at: '2027-01-01T00:00:00Z', ...extra } });

(async () => {
  // Version numbers
  ok(compareVersions('v0.3.0', '0.2.0') === 1, 'newer minor');
  ok(compareVersions('0.2.0', '0.2.0') === 0, 'same');
  ok(compareVersions('v0.10.0', '0.9.9') === 1, 'numeric, not alphabetical');
  ok(compareVersions('1.0', '1.0.1') === -1, 'missing patch counts as 0');
  ok(compareVersions('nonsense', '0.2.0') === 0, 'unreadable is never newer');

  // Release JSON is cleaned
  ok(fromRelease({ tag_name: 'v1.2.3', html_url: 'https://evil.example/x' }).url === 'https://github.com/MichaelAdams25/Calendar/releases', 'foreign link replaced by the release page');
  ok(fromRelease({ tag_name: 'v1.2.3', draft: true }) === null, 'drafts ignored');
  ok(fromRelease({ tag_name: 'v1.2.3', prerelease: true }) === null, 'pre-releases ignored');
  ok(fromRelease({ tag_name: 'latest' }) === null, 'tag without a version ignored');

  // A newer version is found
  {
    const gh = fakeGitHub(release('v0.3.0'));
    const u = createUpdates({ current: '0.2.0', file: freshFile(), fetchImpl: gh });
    const s = await u.check();
    ok(gh.calls.length === 1, 'asked GitHub once');
    ok(s.newer && s.latest.version === '0.3.0', 'newer version reported');
    ok(u.link() === 'https://github.com/MichaelAdams25/Calendar/releases/tag/v0.3.0', 'link goes to that release');
    ok(!JSON.stringify(gh.calls[0].opts.headers).includes('@'), 'no personal details in the request');
    await u.check();
    ok(gh.calls.length === 1, 'not asked again within a day');
    await u.check({ force: true });
    ok(gh.calls.length === 2, 'Check now asks again');
  }

  // Same version, older version, nothing published, errors
  {
    const same = await createUpdates({ current: '0.2.0', file: freshFile(), fetchImpl: fakeGitHub(release('v0.2.0')) }).check();
    ok(!same.newer && same.latest.version === '0.2.0', 'same version: up to date');
    const older = await createUpdates({ current: '0.2.0', file: freshFile(), fetchImpl: fakeGitHub(release('v0.1.0')) }).check();
    ok(!older.newer, 'older release: up to date');
    const none = await createUpdates({ current: '0.2.0', file: freshFile(), fetchImpl: fakeGitHub({ status: 404, body: {} }) }).check();
    ok(!none.newer && none.latest === null && none.lastChecked && !none.error, 'no releases yet');
    const down = await createUpdates({ current: '0.2.0', file: freshFile(), fetchImpl: fakeGitHub({ status: 503, body: {} }) }).check();
    ok(!down.newer && /503/.test(down.error) && !down.lastChecked, 'server error reported, tried again later');
    const offline = await createUpdates({ current: '0.2.0', file: freshFile(), fetchImpl: fakeGitHub(new Error('offline')) }).check();
    ok(offline.error === 'offline', 'offline reported');
  }

  // "Prevent the app from updating or looking for updates."
  {
    const file = freshFile();
    const gh = fakeGitHub(release('v0.3.0'));
    const u = createUpdates({ current: '0.2.0', file, fetchImpl: gh });
    await u.check();
    let s = u.setDisabled(true);
    ok(s.disabled && !s.newer && s.latest === null, 'turning it on hides what was found');
    await u.check({ force: true });
    await u.check();
    ok(gh.calls.length === 1, 'no requests while prevented, even Check now');
    // Kept after a restart
    const gh2 = fakeGitHub(release('v0.3.0'));
    const again = createUpdates({ current: '0.2.0', file, fetchImpl: gh2, now: () => Date.now() + 2 * CHECK_EVERY_MS });
    s = await again.check({ force: true });
    ok(s.disabled && gh2.calls.length === 0, 'still prevented after a restart');
    ok(again.link() === 'https://github.com/MichaelAdams25/Calendar/releases', 'release page still reachable by hand');
    s = again.setDisabled(false);
    s = await again.check();
    ok(!s.disabled && s.newer && gh2.calls.length === 1, 'turning it off checks again');
  }

  // Skip this version, kept after a restart
  {
    const file = freshFile();
    const u = createUpdates({ current: '0.2.0', file, fetchImpl: fakeGitHub(release('v0.3.0')) });
    await u.check();
    ok(u.skip('0.3.0').skipped === '0.3.0', 'skipped');
    ok(createUpdates({ current: '0.2.0', file, fetchImpl: fakeGitHub(release('v0.3.0')) }).status().skipped === '0.3.0', 'skip kept');
  }

  // A damaged settings file is ignored
  {
    const file = freshFile();
    fs.writeFileSync(file, '{not json');
    const s = createUpdates({ current: '0.2.0', file, fetchImpl: fakeGitHub(release('v0.3.0')) }).status();
    ok(!s.disabled && !s.latest, 'damaged file: defaults');
  }

  
// "Update now": which download a release offers.
{
  const asset = (over = {}) => ({ name: 'Daystar.Calendar.zip', size: 159097478, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'https://github.com/MichaelAdams25/Calendar/releases/download/v0.3.0/Daystar.Calendar.zip', ...over });
  const rel = (assets) => fromRelease({ tag_name: 'v0.3.0', html_url: 'https://github.com/MichaelAdams25/Calendar/releases/tag/v0.3.0', assets });
  const d = rel([asset()]).download;
  ok(d && d.size === 159097478 && d.sha256 === 'a'.repeat(64) && d.url.endsWith('/v0.3.0/Daystar.Calendar.zip'), 'download: the zip with its size and fingerprint');
  ok(rel([asset({ name: 'notes.txt' }), asset()]).download.name === 'Daystar.Calendar.zip', 'download: only a .zip');
  ok(rel([asset({ browser_download_url: 'https://github.com/someone-else/Calendar/releases/download/v0.3.0/x.zip' })]).download === null, 'download: never from another repository');
  ok(rel([asset({ browser_download_url: 'https://evil.example/Daystar.Calendar.zip' })]).download === null, 'download: never from another site');
  ok(rel([asset({ size: 12 })]).download === null, 'download: a tiny file is refused');
  ok(rel([asset({ digest: undefined })]).download.sha256 === null, 'download: no fingerprint given -> none (size still checked)');
  ok(rel([]).download === null, 'download: a release without files offers none');
  ok(cleanDownload({ url: 'http://127.0.0.1:5000/x.zip', size: 5000000 }, 'http://127.0.0.1:5000/') !== null, 'download: test mode allows its own stand-in');
  const file = freshFile();
  fs.writeFileSync(file, JSON.stringify({ latest: { version: '0.3.0', url: 'x', download: { url: 'https://evil.example/a.zip', size: 5000000 } } }));
  ok(createUpdates({ current: '0.2.0', file, fetchImpl: fakeGitHub(release('v0.3.0')) }).status().latest.download === null, 'download: a tampered saved file is cleaned');
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(`test-updates: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
