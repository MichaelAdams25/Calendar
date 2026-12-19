// "Update now": installs a newer release into the folder this copy runs from, on a click.
//
//   1. Download the release's zip (only from this repository's release downloads, see
//      updateCheck.js) to a temporary folder, checking its size and GitHub's SHA-256.
//   2. Unpack it with Windows' own tar.exe and check it holds Daystar Calendar.exe and an
//      app.asar whose package.json has the expected version.
//   3. Start small PowerShell helpers (every Windows PC has PowerShell) and quit. One waits for
//      every Daystar Calendar process from this folder to end and copies the new files over
//      the folder (adding and replacing only, so people's own artwork/ and suggestions/ stay;
//      resources/ is mirrored); another, as the normal user, reopens the app once it's done.
//      They're started through Start-Process because a child of the app ends with the app.
//      A folder the user can't write to (Program Files) needs Windows' permission prompt
//      (UAC) for the copy; if it's refused, nothing changes and the app keeps running.
//   4. The reopened app compares its version with the one it was updating to (pending.json)
//      and tells the page whether the update worked.
//
// Only for a packaged copy on Windows: `npm start` must never overwrite Electron itself.

const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const installDir = () => path.dirname(process.execPath);
const exeName = () => path.basename(process.execPath);
const pendingFile = () => path.join(app.getPath('userData'), 'update-pending.json');
const workRoot = () => path.join(os.tmpdir(), 'daystar-update');

function canInstall() {
  return app.isPackaged && process.platform === 'win32';
}

// Can this user write into the app's folder without asking Windows?
function writable(dir) {
  const probe = path.join(dir, `.daystar-write-test-${process.pid}`);
  try { fs.writeFileSync(probe, ''); fs.unlinkSync(probe); return true; } catch { return false; }
}

async function download(dl, dest, onProgress, fetchImpl = fetch) {
  const res = await fetchImpl(dl.url, { headers: { 'User-Agent': 'Daystar-Calendar-updater' }, redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`GitHub answered ${res.status} for the download.`);
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(dest);
  let got = 0, lastPct = -1;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (got > dl.size) throw new Error('The download is bigger than the release says.');
      hash.update(value);
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      const pct = Math.floor((got / dl.size) * 100);
      if (pct !== lastPct) { lastPct = pct; onProgress(pct); }
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  if (got !== dl.size) throw new Error('The download is incomplete. Check the internet connection and try again.');
  if (dl.sha256 && hash.digest('hex') !== dl.sha256) throw new Error('The download doesn\'t match the release (its fingerprint differs), so it wasn\'t installed.');
}

const run = (file, args) => new Promise((resolve, reject) => {
  execFile(file, args, { windowsHide: true, maxBuffer: 1 << 20 }, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout)));
});

// Unpack and find the folder that holds the app; check it's the version we expect.
async function unpack(zip, dir, version) {
  fs.mkdirSync(dir, { recursive: true });
  await run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', dir]);
  const candidates = [dir, ...fs.readdirSync(dir).map((n) => path.join(dir, n))];
  const root = candidates.find((d) => fs.existsSync(path.join(d, 'Daystar Calendar.exe')) && fs.existsSync(path.join(d, 'resources', 'app.asar')));
  if (!root) throw new Error('The download doesn\'t contain Daystar Calendar.');
  let inside = null;
  try { inside = JSON.parse(fs.readFileSync(path.join(root, 'resources', 'app.asar', 'package.json'), 'utf8')).version; } catch { /* checked below */ }
  if (inside !== version) throw new Error(`The download is version ${inside || 'unknown'}, not ${version}.`);
  return root;
}

// The helper scripts. Paths reach them as parameters, never pasted into code.
const COPY_PS1 = String.raw`param([string]$Source, [string]$Target, [string]$Exe, [string]$Result)
$ErrorActionPreference = 'Continue'
$exePath = Join-Path $Target $Exe
# Wait (up to 2 minutes) for every copy of the app from this folder to end.
for ($i = 0; $i -lt 240; $i++) {
  $running = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exePath }
  if (-not $running) { break }
  Start-Sleep -Milliseconds 500
}
Start-Sleep -Milliseconds 500
$opts = @('/R:5', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP')
robocopy $Source $Target /E @opts | Out-Null
$code = $LASTEXITCODE
if ($code -lt 8) {
  # google-client.json (the Google connection some copies were given) is excluded, so it is neither
  # deleted nor replaced by an update.
  robocopy (Join-Path $Source 'resources') (Join-Path $Target 'resources') /MIR /XF google-client.json @opts | Out-Null
  if ($LASTEXITCODE -ge 8) { $code = $LASTEXITCODE }
}
Set-Content -LiteralPath $Result -Value $code
`;

// Started by the app; it may be ended together with the app, so it only starts two helpers
// through Start-Process (which outlive the app) and reports back:
//   copy.ps1   - waits for the app to close and copies (elevated when the folder needs it)
//   reopen.ps1 - as the normal user: waits for copy.ps1's result, then reopens the app
const LAUNCH_PS1 = String.raw`param([string]$Copy, [string]$Reopen, [string]$Source, [string]$Target, [string]$Exe, [string]$Result, [string]$Status, [int]$Elevate)
$q = { param($s) '"' + $s + '"' }
$common = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File '
$copyArgs = $common + (& $q $Copy) + ' -Source ' + (& $q $Source) + ' -Target ' + (& $q $Target) + ' -Exe ' + (& $q $Exe) + ' -Result ' + (& $q $Result)
try {
  if ($Elevate -eq 1) { Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -ArgumentList $copyArgs }
  else { Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList $copyArgs }
} catch {
  Set-Content -LiteralPath $Status -Value 'declined'
  exit 1
}
$reopenArgs = $common + (& $q $Reopen) + ' -Target ' + (& $q $Target) + ' -Exe ' + (& $q $Exe) + ' -Result ' + (& $q $Result)
Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList $reopenArgs
Set-Content -LiteralPath $Status -Value 'started'
`;

const REOPEN_PS1 = String.raw`param([string]$Target, [string]$Exe, [string]$Result)
$log = Join-Path (Split-Path -Parent $Result) 'reopen.log'
# Wait (up to 5 minutes) for the copy to finish, then reopen the app whatever happened.
for ($i = 0; $i -lt 600; $i++) {
  if (Test-Path -LiteralPath $Result) { break }
  Start-Sleep -Milliseconds 500
}
Start-Sleep -Milliseconds 500
try {
  Start-Process -FilePath (Join-Path $Target $Exe) -WorkingDirectory $Target
  Add-Content -LiteralPath $log -Value ('reopened ' + (Get-Date -Format o))
} catch { Add-Content -LiteralPath $log -Value ('could not reopen: ' + $_) }
`;

// Starts the helper; resolves 'started' once it's waiting for the app to quit, or throws.
async function handOver(root, work) {
  const copy = path.join(work, 'copy.ps1');
  const launch = path.join(work, 'launch.ps1');
  const reopen = path.join(work, 'reopen.ps1');
  const status = path.join(work, 'status.txt');
  const result = path.join(work, 'result.txt');
  fs.writeFileSync(copy, COPY_PS1);
  fs.writeFileSync(launch, LAUNCH_PS1);
  fs.writeFileSync(reopen, REOPEN_PS1);
  for (const f of [status, result]) fs.rmSync(f, { force: true });
  const elevate = writable(installDir()) ? 0 : 1;
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', launch,
    '-Copy', copy, '-Reopen', reopen, '-Source', root, '-Target', installDir(), '-Exe', exeName(), '-Result', result, '-Status', status, '-Elevate', String(elevate)],
  // Not `detached`: PowerShell 5.1 started without a console quits at once without running.
  // Hidden and attached, it still outlives the app (Windows doesn't end children with their parent).
  { stdio: 'ignore', windowsHide: true });
  child.on('error', (err) => console.error('[update] could not start the installer:', err.message));
  child.unref();
  // Windows' permission prompt waits for the person, so allow a few minutes.
  for (let i = 0; i < 600; i++) {
    await new Promise((r) => setTimeout(r, 500));
    let s = '';
    try { s = fs.readFileSync(status, 'utf8').trim(); } catch { /* not yet */ }
    if (s === 'started') return { elevate: !!elevate };
    if (s === 'declined') throw new Error('Windows didn\'t give permission to change the app\'s folder, so nothing was changed.');
  }
  throw new Error('The installer didn\'t start. Nothing was changed.');
}

// The whole update. onProgress({ phase: 'download'|'check'|'install', pct? }). On success the
// app quits (quitApp) and the helper reopens it; otherwise it throws and nothing changed.
async function install(latest, { onProgress, quitApp, fetchImpl }) {
  if (!canInstall()) throw new Error('Updating in place only works in the installed app.');
  if (!latest || !latest.download) throw new Error('This release has no download to install. Use the release page instead.');
  const work = path.join(workRoot(), `${latest.version}-${Date.now()}`);
  fs.rmSync(workRoot(), { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const zip = path.join(work, 'update.zip');
  onProgress({ phase: 'download', pct: 0 });
  await download(latest.download, zip, (pct) => onProgress({ phase: 'download', pct }), fetchImpl);
  onProgress({ phase: 'check' });
  const root = await unpack(zip, path.join(work, 'files'), latest.version);
  onProgress({ phase: 'install' });
  fs.writeFileSync(pendingFile(), JSON.stringify({ version: latest.version, from: app.getVersion(), at: Date.now() }));
  try {
    await handOver(root, work);
  } catch (err) {
    fs.rmSync(pendingFile(), { force: true });
    throw err;
  }
  setTimeout(quitApp, 300);
  return true;
}

// After a restart: did an update just finish? { version, ok } or null (and tidy up).
function finished() {
  let pending = null;
  try { pending = JSON.parse(fs.readFileSync(pendingFile(), 'utf8')); } catch { return null; }
  fs.rmSync(pendingFile(), { force: true });
  // Leave the temporary files a while in case the copy is still finishing; remove old ones.
  setTimeout(() => fs.rm(workRoot(), { recursive: true, force: true }, () => {}), 60000);
  if (!pending || typeof pending.version !== 'string') return null;
  return { version: pending.version, ok: pending.version === app.getVersion() };
}

// Will Windows ask for permission (the app's folder isn't writable by this user)?
let permission = null;
const needsPermission = () => (permission === null ? (permission = canInstall() && !writable(installDir())) : permission);

module.exports = { canInstall, install, finished, installDir, needsPermission };
