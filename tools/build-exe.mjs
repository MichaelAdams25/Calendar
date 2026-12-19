// Builds a stand-alone copy of Daystar Calendar for other Windows PCs:
//
//   npm run build
//
// Result:
//   dist/Daystar Calendar/              the folder to give away (no Node.js or npm needed)
//     Daystar Calendar.exe             double-click to start
//     artwork/                         the 5 example pictures (your own pictures are NOT copied)
//     How to use.txt
//   dist/Daystar Calendar.zip          the same folder, zipped: upload THIS to GitHub Releases (no secret)
//   dist/Daystar Calendar - with Google.zip   plus the Google client file; hand-sent to testers only
//
// Only src/ and package.json go into the app. To-dos, Google sign-ins, settings and
// helper suggestions live in each person's own %APPDATA%\Calendar, never in the build.

import { packager } from '@electron/packager';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const NAME = pkg.productName; // "Daystar Calendar"
const outDir = path.join(root, 'dist');
const finalDir = path.join(outDir, NAME);
const zipFile = path.join(outDir, `${NAME}.zip`);

// Everything at the top of the project except these is left out.
const KEEP = new Set(['src', 'package.json']);
const ignore = (p) => {
  if (!p) return false;
  const top = p.replace(/^[\\/]+/, '').split(/[\\/]/)[0];
  return !KEEP.has(top);
};

fs.rmSync(finalDir, { recursive: true, force: true });
fs.rmSync(zipFile, { force: true });

console.log(`Packaging ${NAME} ${pkg.version}...`);
const [built] = await packager({
  dir: root,
  out: outDir,
  name: NAME,
  executableName: NAME,
  platform: 'win32',
  arch: 'x64',
  icon: path.join(root, 'src', 'assets', 'icon.ico'),
  asar: true,
  prune: true,
  overwrite: true,
  ignore,
  appVersion: pkg.version,
  appCopyright: `© ${new Date().getFullYear()}`,
  win32metadata: {
    CompanyName: NAME,
    FileDescription: NAME,
    ProductName: NAME,
    InternalName: NAME,
    OriginalFilename: `${NAME}.exe`,
  },
});
fs.renameSync(built, finalDir);

// Example pictures only; the artwork folder in the project holds the owner's own pictures.
const art = path.join(finalDir, 'artwork');
fs.mkdirSync(art, { recursive: true });
for (const name of fs.readdirSync(path.join(root, 'artwork'))) {
  if (/^placeholder-.*\.png$/i.test(name)) fs.copyFileSync(path.join(root, 'artwork', name), path.join(art, name));
}

fs.writeFileSync(path.join(finalDir, 'How to use.txt'), `${NAME}
${'='.repeat(NAME.length)}

To start: double-click "${NAME}.exe" in this folder.
Keep the whole folder together; the .exe needs the files next to it.
You can put the folder anywhere (Documents, for example) before the first start.

The first time:
- Windows may say "Windows protected your PC", because this app isn't from the
  Microsoft Store. Click "More info", then "Run anyway".
- The app adds itself to the Start Menu and starts when you sign in to Windows.
  To turn that off: Settings > Apps > Startup > ${NAME}.

Closing the window keeps the app in the system tray (by the clock) so reminders
still appear. To quit, right-click the tray icon and choose Quit.

New versions: once a day the app asks GitHub whether there is a newer version and
shows a note if there is (Download opens the page to get it). To update, quit the
app, then replace this folder with the new one. To turn the checks off:
Settings > Updates > "Prevent the app from updating or looking for updates."

Your to-dos are saved in %APPDATA%\\Calendar, not in this folder.
Put your own pictures in the "artwork" folder here to use them as backgrounds.
`.replace(/\n/g, '\r\n'));

// Windows' own tar can write zip files.
execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zipFile, '-C', outDir, NAME], { stdio: 'inherit' });

// Second zip for first installs: the same folder plus the Google client file (git-ignored), so
// the app connects to Google without any setup. Send it by hand to testers you trust, never to
// GitHub. Updates (Update now) never touch that file. The public zip above has no secret.
const clientFile = path.join(root, 'google-client.json');
const googleZip = path.join(outDir, `${NAME} - with Google.zip`);
fs.rmSync(googleZip, { force: true });
let withGoogle = false;
if (fs.existsSync(clientFile)) {
  const stage = path.join(outDir, 'with-google');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.cpSync(finalDir, path.join(stage, NAME), { recursive: true });
  fs.copyFileSync(clientFile, path.join(stage, NAME, 'resources', 'google-client.json'));
  execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', googleZip, '-C', stage, NAME], { stdio: 'inherit' });
  fs.rmSync(stage, { recursive: true, force: true });
  withGoogle = true;
} else {
  console.warn('\nNote: no google-client.json in the project folder, so there is no "with Google" zip.');
}

console.log(`\nDone:\n  ${finalDir}\n  ${zipFile}   <- the one for GitHub Releases (no Google secret)${withGoogle ? `\n  ${googleZip}   <- first install for trusted testers (contains the Google secret; never upload)` : ''}`);
