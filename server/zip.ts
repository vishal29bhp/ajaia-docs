import { inflateRawSync } from "node:zlib";

const CENTRAL_ENTRY = 0x02014b50;
const END_OF_DIRECTORY = 0x06054b50;
const END_LENGTH = 22;
const DEFLATED = 8;

/**
 * Throws when a zip archive unpacks to more than `limit` bytes in total. A .docx is a zip,
 * and a small one can be built to unpack to gigabytes. The sizes written in the archive
 * can lie, so each entry is really unpacked here, stopping as soon as the limit is passed.
 */
export function assertUnpacksWithin(zip: Buffer, limit: number): void {
  let end = zip.length - END_LENGTH;
  while (end >= 0 && zip.readUInt32LE(end) !== END_OF_DIRECTORY) end--;
  if (end < 0) throw new Error("Not a zip archive");

  let remaining = limit;
  let entry = zip.readUInt32LE(end + 16);
  for (let count = zip.readUInt16LE(end + 10); count > 0; count--) {
    if (zip.readUInt32LE(entry) !== CENTRAL_ENTRY) throw new Error("Damaged zip archive");
    const method = zip.readUInt16LE(entry + 10);
    const packedSize = zip.readUInt32LE(entry + 20);
    const local = zip.readUInt32LE(entry + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const packed = zip.subarray(start, start + packedSize);

    const size =
      method === DEFLATED && remaining > 0
        ? inflateRawSync(packed, { maxOutputLength: remaining }).length
        : packed.length;
    remaining -= size;
    if (remaining < 0) throw new Error("Archive unpacks to too much data");

    entry +=
      46 +
      zip.readUInt16LE(entry + 28) +
      zip.readUInt16LE(entry + 30) +
      zip.readUInt16LE(entry + 32);
  }
}
