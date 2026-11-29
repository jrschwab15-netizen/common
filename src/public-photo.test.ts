import { describe, expect, it } from "vitest";
import { publicPhoto } from "../supabase/functions/common-api/public-photo";

const ascii = (text: string) => Array.from(new TextEncoder().encode(text));

describe("public photos", () => {
  it("removes JPEG metadata between scans and discards trailing bytes", () => {
    const scan = [255, 218, 0, 2, 13, 255, 0, 47, 255, 208, 1];
    const input = Uint8Array.of(
      255, 216, 255, 225, 0, 5, ...ascii("GPS"), ...scan,
      255, 254, 0, 6, ...ascii("name"), ...scan, 255, 217, ...ascii("extra"),
    );
    expect(publicPhoto(input, "image/jpeg")).toEqual(
      Uint8Array.of(255, 216, ...scan, ...scan, 255, 217),
    );
    const oriented = publicPhoto(input, "image/jpeg", 6);
    expect(Array.from(oriented.subarray(2, 12))).toEqual([255, 225, 0, 34, ...ascii("Exif"), 0, 0]);
    expect(oriented[31]).toBe(6);
  });

  it("keeps PNG image chunks and drops text, EXIF, and trailing bytes", () => {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    const chunk = (name: string) => [0, 0, 0, 1, ...ascii(name), 42, 0, 0, 0, 0];
    const input = Uint8Array.of(...signature, ...chunk("IHDR"), ...chunk("eXIf"),
      ...chunk("tEXt"), ...chunk("IDAT"), ...chunk("IEND"), 42);
    expect(publicPhoto(input, "image/png")).toEqual(
      Uint8Array.of(...signature, ...chunk("IHDR"), ...chunk("IDAT"), ...chunk("IEND")),
    );
  });

  it("resets WebP metadata flags, clears padding, and rewrites the size", () => {
    const chunk = (name: string, bytes: number[]) =>
      [...ascii(name), bytes.length, 0, 0, 0, ...bytes, ...(bytes.length % 2 ? [255] : [])];
    const input = Uint8Array.of(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"),
      ...chunk("VP8X", [0x3c, ...Array(9).fill(0)]), ...chunk("EXIF", [42]),
      ...chunk("XMP ", [42]), ...chunk("VP8L", [42]));
    const result = publicPhoto(input, "image/webp");
    expect(result[20]).toBe(0x10);
    expect(result.at(-1)).toBe(0);
    expect(new DataView(result.buffer).getUint32(4, true)).toBe(result.length - 8);
    expect(new TextDecoder().decode(result)).not.toMatch(/EXIF|XMP/);
  });
});
