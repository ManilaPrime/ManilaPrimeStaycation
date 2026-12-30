// scripts/optimize-images.mjs
// Converts local JPG/PNG/JFIF images in /images to optimized WebP copies.
// Usage:
//   node scripts/optimize-images.mjs        -> converts key amenity/guide photos
//   node scripts/optimize-images.mjs --all  -> converts all JPG/PNG/JFIF images without existing .webp

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IMAGES_DIR = path.resolve(__dirname, "..", "images");
const CONVERT_ALL = process.argv.includes("--all");
const MAX_WIDTH = 1280;
const QUALITY = 80;

const PRIORITY_FILES = [
  "pool.jpg",
  "gym.jpg",
  "garden.jpg",
  "art.jpg",
  "lobby.jfif",
];

async function run() {
  let sharp;
  try {
    ({ default: sharp } = await import("sharp"));
  } catch {
    console.error("sharp is not installed. Run: npm install -D sharp");
    process.exit(1);
  }

  const allEntries = fs.readdirSync(IMAGES_DIR);
  const targets = CONVERT_ALL
    ? allEntries.filter((f) => /\.(jpe?g|png|jfif)$/i.test(f))
    : PRIORITY_FILES.filter((f) => allEntries.includes(f));

  if (targets.length === 0) {
    console.log("No matching images found to optimize.");
    return;
  }

  let savedBytes = 0;
  for (const file of targets) {
    const srcPath = path.join(IMAGES_DIR, file);
    const outName = file.replace(/\.(jpe?g|png|jfif)$/i, ".webp");
    const outPath = path.join(IMAGES_DIR, outName);

    if (fs.existsSync(outPath) && !process.argv.includes("--force")) {
      console.log(`skip (exists): ${outName}`);
      continue;
    }

    const srcSize = fs.statSync(srcPath).size;
    await sharp(srcPath)
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toFile(outPath);

    const outSize = fs.statSync(outPath).size;
    savedBytes += Math.max(0, srcSize - outSize);
    console.log(
      `converted: ${file} (${Math.round(srcSize / 1024)} KB) -> ${outName} (${Math.round(outSize / 1024)} KB)`
    );
  }

  console.log(`Done. Potential payload savings: ${Math.round(savedBytes / 1024)} KB`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
