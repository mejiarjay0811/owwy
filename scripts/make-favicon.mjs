/**
 * A real favicon.ico, so a cold load isn't a 404.
 *
 * Every browser asks for /favicon.ico whether or not a page declares icons —
 * it is the one icon path that predates the link element. Without the file,
 * every first visit logged a 404 and the tab fell back to a blank page glyph
 * before the SVG arrived.
 *
 * ICO has allowed PNG-compressed entries since Vista, so the file is a small
 * directory wrapped around two PNGs rather than a bitmap format of its own.
 *
 *   node scripts/make-favicon.mjs
 */
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const SOURCE = "public/icons/app-icon-1024.png";
const SIZES = [16, 32, 48];

const images = await Promise.all(SIZES.map((size) => sharp(SOURCE).resize(size, size, { fit: "cover" }).png({ compressionLevel: 9 }).toBuffer()));

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // 1 = icon
header.writeUInt16LE(SIZES.length, 4);

let offset = 6 + SIZES.length * 16;
const entries = SIZES.map((size, i) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0); // width, 0 means 256
  entry.writeUInt8(size >= 256 ? 0 : size, 1); // height
  entry.writeUInt8(0, 2); // palette colours
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // colour planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(images[i].length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += images[i].length;
  return entry;
});

const ico = Buffer.concat([header, ...entries, ...images]);
writeFileSync("public/favicon.ico", ico);
console.log(`public/favicon.ico — ${SIZES.join(", ")}px, ${(ico.length / 1024).toFixed(1)} KB`);
