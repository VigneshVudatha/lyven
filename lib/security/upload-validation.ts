export type VerifiedImageType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/avif';
export type VerifiedImageExtension = 'png' | 'jpg' | 'webp' | 'avif';

export interface UploadValidationOptions {
  allowedTypes: VerifiedImageType[];
  maxBytes: number;
}

export interface UploadValidationResult {
  valid: boolean;
  mimeType?: VerifiedImageType;
  extension?: VerifiedImageExtension;
  error?: string;
}

const MIME_TO_EXTENSIONS: Record<VerifiedImageType, { canonical: VerifiedImageExtension; accepted: string[] }> = {
  'image/png': { canonical: 'png', accepted: ['png'] },
  'image/jpeg': { canonical: 'jpg', accepted: ['jpg', 'jpeg'] },
  'image/webp': { canonical: 'webp', accepted: ['webp'] },
  'image/avif': { canonical: 'avif', accepted: ['avif'] },
};

const AVIF_MAJOR_BRANDS = new Set(['avif', 'avis']);
const AVIF_COMPATIBLE_BRANDS = new Set(['avif', 'avis']);

export function normalizeClientMimeType(mimeType: string): string {
  const normalized = (mimeType || '').trim().toLowerCase().split(';')[0].trim();
  if (normalized === 'image/jpg') return 'image/jpeg';
  return normalized;
}

export function extractFileExtension(fileName: string): string | null {
  const clean = (fileName || '').trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) {
    return null;
  }
  return clean.slice(lastDot + 1).toLowerCase();
}

/**
 * Detect actual image format using magic-byte signatures.
 * Rejects SVG, HTML, XML, scripts, executables, and truncated files.
 */
export function detectImageTypeFromBytes(bytes: Uint8Array): VerifiedImageType | null {
  if (!bytes || bytes.length < 3) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  // AVIF (ISO BMFF): valid ftyp box size (>= 16, 4-byte aligned), "ftyp" at 4..7,
  // and either major_brand in {"avif", "avis"} or major_brand === "mif1" with an
  // AVIF-compatible brand ("avif" or "avis") in compatible_brands (offset 16+).
  if (
    bytes.length >= 16 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const ftypBoxSize =
      ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;

    if (ftypBoxSize >= 16 && ftypBoxSize % 4 === 0) {
      const majorBrand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
      if (AVIF_MAJOR_BRANDS.has(majorBrand)) {
        return 'image/avif';
      }

      if (majorBrand === 'mif1') {
        const scanEnd = Math.min(ftypBoxSize, bytes.length);
        for (let offset = 16; offset + 4 <= scanEnd; offset += 4) {
          const compatBrand = String.fromCharCode(
            bytes[offset],
            bytes[offset + 1],
            bytes[offset + 2],
            bytes[offset + 3]
          );
          if (AVIF_COMPATIBLE_BRANDS.has(compatBrand)) {
            return 'image/avif';
          }
        }
      }
    }
  }

  return null;
}

/**
 * Pure validation function operating on raw bytes and metadata.
 */
export function validateUploadedImageBytes(params: {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  declaredSize?: number;
  allowedTypes: VerifiedImageType[];
  maxBytes: number;
}): UploadValidationResult {
  const { bytes, fileName, mimeType, declaredSize, allowedTypes, maxBytes } = params;

  const actualSize = bytes?.length ?? 0;
  if (actualSize <= 0 || (declaredSize !== undefined && declaredSize <= 0)) {
    return { valid: false, error: 'Uploaded file is empty' };
  }

  if (actualSize > maxBytes || (declaredSize !== undefined && declaredSize > maxBytes)) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return { valid: false, error: `File size exceeds ${maxMb}MB limit` };
  }

  const normalizedMime = normalizeClientMimeType(mimeType);
  if (!allowedTypes.includes(normalizedMime as VerifiedImageType)) {
    return { valid: false, error: 'Unsupported file type' };
  }

  const detectedType = detectImageTypeFromBytes(bytes);
  if (!detectedType || !allowedTypes.includes(detectedType)) {
    return { valid: false, error: 'Invalid or unsupported image file signature' };
  }

  // Reject MIME spoofing (e.g., client claims image/png on a JPEG or HTML file)
  if (detectedType !== normalizedMime) {
    return { valid: false, error: 'File content does not match declared image type' };
  }

  // Reject mismatched or dangerous extensions (e.g., .html, .svg, .exe)
  const ext = extractFileExtension(fileName);
  const spec = MIME_TO_EXTENSIONS[detectedType];
  if (ext && !spec.accepted.includes(ext)) {
    return { valid: false, error: 'File extension does not match verified image format' };
  }

  return {
    valid: true,
    mimeType: detectedType,
    extension: spec.canonical,
  };
}

/**
 * Validate a Web File before buffering into memory (size & MIME pre-check)
 * and then verify magic-byte signature and extension consistency.
 */
export async function validateUploadedFile(
  file: File,
  options: UploadValidationOptions
): Promise<UploadValidationResult & { buffer?: Buffer }> {
  const { allowedTypes, maxBytes } = options;

  if (!file || file.size <= 0) {
    return { valid: false, error: 'Uploaded file is empty' };
  }

  if (file.size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return { valid: false, error: `File size exceeds ${maxMb}MB limit` };
  }

  const normalizedMime = normalizeClientMimeType(file.type);
  if (!allowedTypes.includes(normalizedMime as VerifiedImageType)) {
    return { valid: false, error: 'Unsupported file type' };
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const result = validateUploadedImageBytes({
    bytes: buffer,
    fileName: file.name,
    mimeType: file.type,
    declaredSize: file.size,
    allowedTypes,
    maxBytes,
  });

  if (!result.valid) {
    return result;
  }

  return {
    ...result,
    buffer,
  };
}
