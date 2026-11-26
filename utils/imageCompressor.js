const sharp = require("sharp");

const DEFAULT_MAX_WIDTH = 1600;
const DEFAULT_MAX_HEIGHT = 1200;
const DEFAULT_QUALITY = 80;

/**
 * Compresses and resizes an uploaded image buffer to WebP format.
 * Preserves aspect ratio and skips upscaling smaller images.
 *
 * @param {Buffer} buffer - Raw uploaded image buffer
 * @param {object} [options]
 * @param {number} [options.maxWidth=1600]
 * @param {number} [options.maxHeight=1200]
 * @param {number} [options.quality=80]
 * @returns {Promise<{ buffer: Buffer, mimetype: string, ext: string }>}
 */
async function compressImage(buffer, options = {}) {
  const {
    maxWidth = DEFAULT_MAX_WIDTH,
    maxHeight = DEFAULT_MAX_HEIGHT,
    quality = DEFAULT_QUALITY,
  } = options;

  const compressedBuffer = await sharp(buffer)
    .rotate()
    .resize({
      width: maxWidth,
      height: maxHeight,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality })
    .toBuffer();

  return {
    buffer: compressedBuffer,
    mimetype: "image/webp",
    ext: ".webp",
    originalSize: buffer.length,
    compressedSize: compressedBuffer.length,
  };
}

module.exports = { compressImage };
