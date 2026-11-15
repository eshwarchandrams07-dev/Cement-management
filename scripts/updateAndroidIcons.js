import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const iconSrc = path.join(rootDir, 'assets', 'icon.png');
const coverSrc = path.join(rootDir, 'assets', 'cemstex_cover.png');
const resDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'res');

console.log('🎨 Generating CemSteax Android Icons & Splash Screens...');

// 1. Update ic_launcher_background.xml in values and drawable
const valBgXml = path.join(resDir, 'values', 'ic_launcher_background.xml');
fs.writeFileSync(valBgXml, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#B82718</color>
</resources>
`, 'utf8');

const drawBgXml = path.join(resDir, 'drawable', 'ic_launcher_background.xml');
fs.writeFileSync(drawBgXml, `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportHeight="108"
    android:viewportWidth="108">
    <path
        android:fillColor="#B82718"
        android:pathData="M0,0h108v108h-108z" />
</vector>
`, 'utf8');

// 2. Mipmap launcher icons
const densities = [
  { dir: 'mipmap-mdpi', iconSize: 48, fgInner: 72, fgTotal: 108 },
  { dir: 'mipmap-hdpi', iconSize: 72, fgInner: 108, fgTotal: 162 },
  { dir: 'mipmap-xhdpi', iconSize: 96, fgInner: 144, fgTotal: 216 },
  { dir: 'mipmap-xxhdpi', iconSize: 144, fgInner: 216, fgTotal: 324 },
  { dir: 'mipmap-xxxhdpi', iconSize: 192, fgInner: 288, fgTotal: 432 }
];

for (const d of densities) {
  const targetFolder = path.join(resDir, d.dir);
  if (!fs.existsSync(targetFolder)) fs.mkdirSync(targetFolder, { recursive: true });

  const iconPath = path.join(targetFolder, 'ic_launcher.png');
  const roundPath = path.join(targetFolder, 'ic_launcher_round.png');
  const fgPath = path.join(targetFolder, 'ic_launcher_foreground.png');
  const tmpInner = path.join(targetFolder, 'tmp_inner.png');

  // Generate ic_launcher.png & ic_launcher_round.png
  execSync(`sips -z ${d.iconSize} ${d.iconSize} "${iconSrc}" --out "${iconPath}"`, { stdio: 'ignore' });
  fs.copyFileSync(iconPath, roundPath);

  // Generate adaptive ic_launcher_foreground.png with safe margin padded in CemSteax red (#B82718)
  execSync(`sips -z ${d.fgInner} ${d.fgInner} "${iconSrc}" --out "${tmpInner}"`, { stdio: 'ignore' });
  execSync(`sips -p ${d.fgTotal} ${d.fgTotal} --padColor B82718 "${tmpInner}" --out "${fgPath}"`, { stdio: 'ignore' });
  if (fs.existsSync(tmpInner)) fs.unlinkSync(tmpInner);

  console.log(`  ✓ Updated ${d.dir} (${d.iconSize}x${d.iconSize}, fg: ${d.fgTotal}x${d.fgTotal})`);
}

// 3. Splash Screens
const splashes = [
  { folder: 'drawable', w: 480, h: 320 },
  { folder: 'drawable-port-mdpi', w: 320, h: 480 },
  { folder: 'drawable-port-hdpi', w: 480, h: 800 },
  { folder: 'drawable-port-xhdpi', w: 720, h: 1280 },
  { folder: 'drawable-port-xxhdpi', w: 960, h: 1600 },
  { folder: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
  { folder: 'drawable-land-mdpi', w: 480, h: 320 },
  { folder: 'drawable-land-hdpi', w: 800, h: 480 },
  { folder: 'drawable-land-xhdpi', w: 1280, h: 720 },
  { folder: 'drawable-land-xxhdpi', w: 1600, h: 960 },
  { folder: 'drawable-land-xxxhdpi', w: 1920, h: 1280 }
];

for (const s of splashes) {
  const targetFolder = path.join(resDir, s.folder);
  if (!fs.existsSync(targetFolder)) fs.mkdirSync(targetFolder, { recursive: true });
  const outPath = path.join(targetFolder, 'splash.png');
  // Resize cover to splash size
  execSync(`sips -z ${s.h} ${s.w} "${coverSrc}" --out "${outPath}"`, { stdio: 'ignore' });
  console.log(`  ✓ Updated splash in ${s.folder} (${s.w}x${s.h})`);
}

console.log('✅ ALL Android launcher icons and splash screens updated to official CemSteax logo!');

