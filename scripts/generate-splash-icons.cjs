const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const srcIcon = path.join(__dirname, '../public/icon.png');
const resDir = path.join(__dirname, '../android/app/src/main/res');

// Sized at ~52% of canvas so the circle fits completely inside the Android 12+
// 115dp inner circle mask without clipping any edge or corner, and appears sleeker and smaller.
const densities = [
  { folder: 'drawable-mdpi', canvasSize: 160, iconSize: 84 },
  { folder: 'drawable-hdpi', canvasSize: 240, iconSize: 126 },
  { folder: 'drawable-xhdpi', canvasSize: 320, iconSize: 168 },
  { folder: 'drawable-xxhdpi', canvasSize: 480, iconSize: 252 },
  { folder: 'drawable-xxxhdpi', canvasSize: 640, iconSize: 336 },
  { folder: 'drawable', canvasSize: 480, iconSize: 252 }
];

async function generate() {
  for (const { folder, canvasSize, iconSize } of densities) {
    const targetDir = path.join(resDir, folder);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const resizedLogo = await sharp(srcIcon)
      .resize(iconSize, iconSize, { kernel: 'lanczos3' })
      .toBuffer();

    const top = Math.round((canvasSize - iconSize) / 2);
    const left = Math.round((canvasSize - iconSize) / 2);

    const outPath = path.join(targetDir, 'splash_icon.png');
    await sharp({
      create: {
        width: canvasSize,
        height: canvasSize,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      }
    })
      .composite([{ input: resizedLogo, top, left }])
      .png({ compressionLevel: 9, quality: 100 })
      .toFile(outPath);

    console.log(`Generated ${outPath} (${canvasSize}x${canvasSize}, icon ${iconSize}px)`);
  }
}

generate().catch(console.error);
