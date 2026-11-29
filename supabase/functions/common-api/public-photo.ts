const pngChunks = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "sRGB", "gAMA", "cHRM", "acTL", "fcTL", "fdAT"]);
const webpChunks = new Set(["VP8X", "VP8 ", "VP8L", "ALPH"]);

function join(parts: Uint8Array[]) {
  const output = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function cleanJpeg(bytes: Uint8Array, view: DataView, orientation?: number) {
  const parts = [bytes.subarray(0, 2)];
  if (orientation && Number.isInteger(orientation) && orientation >= 2 && orientation <= 8) {
    // Generate a new EXIF block with only the camera orientation.
    parts.push(Uint8Array.of(
      0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0,
      77, 77, 0, 42, 0, 0, 0, 8, 0, 1,
      1, 18, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0,
    ));
  }
  let offset = 2;
  let sawScan = false;
  while (offset + 2 <= bytes.length) {
    const start = offset;
    if (bytes[offset++] !== 0xff) break;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9 && sawScan) {
      parts.push(Uint8Array.of(0xff, 0xd9));
      return join(parts);
    }
    if (offset + 2 > bytes.length) break;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) break;
    offset += length;
    if (marker === 0xda) {
      sawScan = true;
      // An unstuffed marker outside the restart range ends an entropy scan.
      while (offset + 1 < bytes.length) {
        if (bytes[offset] !== 0xff) { offset++; continue; }
        let next = offset + 1;
        while (bytes[next] === 0xff) next++;
        const code = bytes[next];
        if (code !== 0 && !(code >= 0xd0 && code <= 0xd7)) break;
        offset = next + 1;
      }
    }
    // Keep coding segments and scan data. APP and COM segments can contain
    // account names, embedded thumbnails, GPS, or arbitrary metadata.
    if ((marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8) ||
        (marker >= 0xda && marker <= 0xdf)) {
      parts.push(bytes.subarray(start, offset));
    }
  }
  throw Error("Incomplete JPEG image.");
}

export function publicPhoto(bytes: Uint8Array, mime: string, orientation?: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/jpeg") return cleanJpeg(bytes, view, orientation);

  const png = mime === "image/png";
  if (!png && mime !== "image/webp") throw Error("Unsupported photo format.");
  const offsetStart = png ? 8 : 12;
  const parts = [bytes.slice(0, offsetStart)];
  const decoder = new TextDecoder("ascii");
  let hasPixels = false;
  let endOfImage = false;
  for (let offset = offsetStart; offset + 8 <= bytes.length;) {
    const length = view.getUint32(offset + (png ? 0 : 4), !png);
    const typeStart = offset + (png ? 4 : 0);
    const type = decoder.decode(bytes.subarray(typeStart, typeStart + 4));
    const end = offset + 8 + length + (png ? 4 : length % 2);
    if (end > bytes.length) throw Error("Incomplete photo chunk.");
    if ((png ? pngChunks : webpChunks).has(type)) {
      const chunk = bytes.slice(offset, end);
      if (type === "VP8X") {
        if (length !== 10 || (chunk[8] & 0x02)) throw Error("Choose a still WebP photo.");
        chunk[8] &= 0x10; // Keep only the transparency flag.
      }
      if (!png && length % 2) chunk[chunk.length - 1] = 0;
      parts.push(chunk);
    }
    hasPixels ||= type === "IDAT" || type === "VP8 " || type === "VP8L";
    offset = end;
    if (png ? type === "IEND" : offset === bytes.length) {
      endOfImage = true;
      break;
    }
  }
  if (!hasPixels || !endOfImage) throw Error("Incomplete photo image.");
  const output = join(parts);
  if (!png) new DataView(output.buffer).setUint32(4, output.length - 8, true);
  return output;
}
