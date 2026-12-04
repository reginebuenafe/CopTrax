import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { validatePhotoDataUrl } from "../../supabase/functions/_shared/supplier_registration_validation.mjs";

const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const url = (bytes, mime = "image/jpeg") => `data:${mime};base64,${b64(bytes)}`;

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(width, height, { truncate = false } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 0;
  // Random-ish data so it does not compress away below the minimum size.
  const raw = Buffer.alloc((width + 1) * height);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  const file = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]);
  return truncate ? file.subarray(0, file.length - 20) : file;
}
function jpeg(width, height, { complete = true, pad = 2000 } = {}) {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const body = Buffer.alloc(pad, 0x11);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02]), sof, Buffer.from([0xff, 0xda, 0x00, 0x02]), body, complete ? Buffer.from([0xff, 0xd9]) : Buffer.alloc(0)]);
}

test("accepts a valid JPEG and PNG and reports their real type and size", () => {
  const j = validatePhotoDataUrl(url(jpeg(640, 480)));
  assert.deepEqual([j.mimeType, j.extension, j.width, j.height], ["image/jpeg", "jpg", 640, 480]);
  const p = validatePhotoDataUrl(url(png(300, 300), "image/png"));
  assert.deepEqual([p.mimeType, p.extension, p.width, p.height], ["image/png", "png", 300, 300]);
});

test("accepts a camera/browser JPEG sent with an empty or generic MIME type", () => {
  assert.equal(validatePhotoDataUrl(url(jpeg(640, 480), "")).extension, "jpg");
  assert.equal(validatePhotoDataUrl(url(jpeg(640, 480), "application/octet-stream")).extension, "jpg");
});

test("rejects files whose bytes are not an image, whatever the label says", () => {
  const html = Buffer.from("<html><script>alert(1)</script></html>".repeat(100));
  assert.throws(() => validatePhotoDataUrl(url(html, "image/jpeg")), /JPEG, PNG, and HEIC/);
  assert.throws(() => validatePhotoDataUrl(url(Buffer.from("%PDF-1.4".repeat(300)), "image/png")), /JPEG, PNG, and HEIC/);
  assert.throws(() => validatePhotoDataUrl(url(Buffer.from("GIF89a" + "x".repeat(2000)), "image/gif")), /JPEG, PNG, and HEIC/);
});

test("rejects a declared MIME type that contradicts the contents", () => {
  assert.throws(() => validatePhotoDataUrl(url(jpeg(640, 480), "image/png")), /does not match/);
  assert.throws(() => validatePhotoDataUrl(url(png(300, 300), "image/jpeg")), /does not match/);
});

test("rejects truncated JPEG and PNG files", () => {
  assert.throws(() => validatePhotoDataUrl(url(jpeg(640, 480, { complete: false }))), /incomplete or corrupted/);
  assert.throws(() => validatePhotoDataUrl(url(png(300, 300, { truncate: true }), "image/png")), /incomplete or corrupted/);
});

test("rejects empty, tiny, and badly encoded input", () => {
  assert.throws(() => validatePhotoDataUrl(""), /JPEG, PNG or HEIC/);
  assert.throws(() => validatePhotoDataUrl(undefined), /JPEG, PNG or HEIC/);
  assert.throws(() => validatePhotoDataUrl({ not: "a string" }), /JPEG, PNG or HEIC/);
  assert.throws(() => validatePhotoDataUrl("data:image/jpeg;base64,"), /JPEG, PNG or HEIC/);
  assert.throws(() => validatePhotoDataUrl("data:image/jpeg;base64,@@@@"), /JPEG, PNG or HEIC/);
  assert.throws(() => validatePhotoDataUrl("not a data url"), /JPEG, PNG or HEIC/);
  assert.throws(() => validatePhotoDataUrl(url(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))), /too small or empty/);
});

test("rejects images that are too small or absurdly large in dimensions", () => {
  assert.throws(() => validatePhotoDataUrl(url(jpeg(50, 50))), /too small/);
  assert.throws(() => validatePhotoDataUrl(url(jpeg(40000, 40000))), /dimensions are too large/);
});

test("enforces the size limit before decoding the whole payload", () => {
  const big = jpeg(640, 480, { pad: 11 * 1024 * 1024 });
  assert.throws(() => validatePhotoDataUrl(url(big)), /10 MB/);
  const huge = "data:image/jpeg;base64," + "A".repeat(40 * 1024 * 1024);
  assert.throws(() => validatePhotoDataUrl(huge), /10 MB or less/);
});

test("accepts a HEIC file by its brand and rejects AVIF-only containers", () => {
  const box = (brand, compat) => {
    const b = Buffer.alloc(32);
    b.writeUInt32BE(32, 0); b.write("ftyp", 4, "ascii"); b.write(brand, 8, "ascii");
    b.write(compat, 16, "ascii");
    return Buffer.concat([b, Buffer.alloc(2000, 1)]);
  };
  assert.equal(validatePhotoDataUrl(url(box("heic", "mif1"), "image/heic")).extension, "heic");
  assert.throws(() => validatePhotoDataUrl(url(box("avif", "mif1"), "image/heic")), /JPEG, PNG, and HEIC/);
});
