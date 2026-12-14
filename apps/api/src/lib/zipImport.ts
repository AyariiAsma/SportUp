import zlib from 'zlib';
import {
  parseFit,
  parseGpxOrTcxText,
  ParsedImportedActivity,
} from '@sportup/shared';

const MAX_ZIP_FILES = 30;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface ExtractedZipEntry {
  filename: string;
  data: Buffer;
}

/**
 * Pure Node.js ZIP reader supporting STORED (0) and DEFLATED (8) entries via Central Directory.
 * Enforces entry-count and byte-size limits to guard against zip bombs.
 */
export function extractActivityFilesFromZip(zipBuffer: Buffer): ExtractedZipEntry[] {
  // Locate End of Central Directory signature 0x06054b50 from the end
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP archive: missing central directory');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (cdOffset >= zipBuffer.length) {
    throw new Error('Corrupted ZIP archive offset');
  }

  const results: ExtractedZipEntry[] = [];
  let cursor = cdOffset;
  let totalBytes = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > zipBuffer.length) break;
    if (zipBuffer.readUInt32LE(cursor) !== 0x02014b50) break;

    const method = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const filename = zipBuffer.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    cursor += 46 + nameLen + extraLen + commentLen;

    const lower = filename.toLowerCase();
    const isActivityFile =
      !filename.endsWith('/') &&
      !filename.startsWith('__MACOSX/') &&
      (lower.endsWith('.gpx') ||
        lower.endsWith('.tcx') ||
        lower.endsWith('.fit') ||
        lower.endsWith('.gpx.gz') ||
        lower.endsWith('.tcx.gz') ||
        lower.endsWith('.fit.gz'));

    if (!isActivityFile) continue;

    if (uncompressedSize > MAX_SINGLE_FILE_BYTES) {
      throw new Error(`Archive entry "${filename}" exceeds 10MB limit`);
    }
    totalBytes += uncompressedSize;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error('Archive uncompressed size exceeds 25MB safety limit');
    }

    if (localHeaderOffset + 30 > zipBuffer.length) continue;
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = Math.min(zipBuffer.length, dataStart + compressedSize);
    const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);

    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(compressedSlice);
    } else if (method === 8) {
      data = zlib.inflateRawSync(compressedSlice, { maxOutputLength: MAX_SINGLE_FILE_BYTES });
    } else {
      continue;
    }

    // Decompress .gz payloads commonly found inside Strava bulk exports (e.g., activities/123.fit.gz)
    let normalizedName = filename;
    if (lower.endsWith('.gz')) {
      data = zlib.gunzipSync(data, { maxOutputLength: MAX_SINGLE_FILE_BYTES });
      normalizedName = filename.slice(0, -3);
    }

    results.push({ filename: normalizedName, data });
    if (results.length >= MAX_ZIP_FILES) break;
  }

  return results;
}

/**
 * Parses a buffer (single .gpx, .tcx, .fit, .gz, or .zip archive) into 1..N ParsedImportedActivity objects.
 */
export function parseActivityUploadPayload(
  filename: string,
  rawBuffer: Buffer,
  requestedFormat: 'gpx' | 'tcx' | 'fit' | 'zip' | 'auto' = 'auto'
): ParsedImportedActivity[] {
  const lower = filename.toLowerCase();
  const format =
    requestedFormat !== 'auto'
      ? requestedFormat
      : lower.endsWith('.zip')
      ? 'zip'
      : lower.endsWith('.fit') || lower.endsWith('.fit.gz')
      ? 'fit'
      : lower.endsWith('.tcx') || lower.endsWith('.tcx.gz')
      ? 'tcx'
      : 'gpx';

  if (format === 'zip') {
    const entries = extractActivityFilesFromZip(rawBuffer);
    if (entries.length === 0) {
      throw new Error('No .gpx, .tcx, or .fit activity files found inside ZIP archive');
    }
    const parsedList: ParsedImportedActivity[] = [];
    for (const entry of entries) {
      try {
        const entryParsed = parseSingleEntry(entry.filename, entry.data);
        if (entryParsed.points.length >= 2) {
          parsedList.push({
            ...entryParsed,
            title:
              entryParsed.title ||
              entry.filename.split('/').pop()?.replace(/\.(gpx|tcx|fit)$/i, ''),
          });
        }
      } catch {
        // Skip corrupt individual entries inside bulk archives
      }
    }
    return parsedList;
  }

  const data = lower.endsWith('.gz')
    ? zlib.gunzipSync(rawBuffer, { maxOutputLength: MAX_SINGLE_FILE_BYTES })
    : rawBuffer;
  const cleanName = lower.endsWith('.gz') ? filename.slice(0, -3) : filename;

  if (format === 'fit') {
    return [parseFit(new Uint8Array(data))];
  }
  return [parseGpxOrTcxText(cleanName, data.toString('utf8'))];
}

function parseSingleEntry(filename: string, data: Buffer): ParsedImportedActivity {
  if (filename.toLowerCase().endsWith('.fit')) {
    return parseFit(new Uint8Array(data));
  }
  return parseGpxOrTcxText(filename, data.toString('utf8'));
}
