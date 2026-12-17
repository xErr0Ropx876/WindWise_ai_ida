import multer from "multer";
import { HttpError } from "./errorHandler.js";

export const MAX_INSPECTION_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB (Atlas-safe & memory-safe)
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const inspectionImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_INSPECTION_IMAGE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        new HttpError(
          400,
          "INVALID_IMAGE_TYPE",
          "Only JPEG, PNG, and WebP inspection photographs are permitted."
        )
      );
      return;
    }
    cb(null, true);
  },
});

export function verifyImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}
