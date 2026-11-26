const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const MAX_VIDEO_SECONDS = 30;

async function getVideoDuration(filePath) {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    filePath,
  ]);
  const duration = Number.parseFloat(String(stdout).trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    const err = new Error("Unable to read video duration");
    err.statusCode = 400;
    throw err;
  }
  return duration;
}

/**
 * Validates that a video is at most 30 seconds and compresses it to MP4 (H.264/AAC, max 720p).
 *
 * @param {Buffer} buffer - Raw uploaded video buffer (up to 200MB)
 * @param {string} [inputExt=".mp4"] - Original file extension hint
 * @returns {Promise<{ buffer: Buffer, mimetype: string, ext: string, duration: number }>}
 */
async function compressVideo(buffer, inputExt = ".mp4") {
  const tmpDir = os.tmpdir();
  const id = crypto.randomUUID();
  const safeExt = inputExt.startsWith(".") ? inputExt : `.${inputExt}`;
  const inputPath = path.join(tmpDir, `urbann-vid-in-${id}${safeExt}`);
  const outputPath = path.join(tmpDir, `urbann-vid-out-${id}.mp4`);

  try {
    await fs.promises.writeFile(inputPath, buffer);

    const duration = await getVideoDuration(inputPath);
    if (duration > MAX_VIDEO_SECONDS) {
      const err = new Error(
        `Video duration (${duration.toFixed(1)}s) exceeds the maximum allowed ${MAX_VIDEO_SECONDS} seconds`
      );
      err.statusCode = 400;
      throw err;
    }

    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        inputPath,
        "-t",
        String(MAX_VIDEO_SECONDS),
        "-vf",
        "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "28",
        "-threads",
        "0",
        "-movflags",
        "+faststart",
        "-c:a",
        "aac",
        "-b:a",
        "96k",
        outputPath,
      ],
      { maxBuffer: 10 * 1024 * 1024 }
    );

    const compressedBuffer = await fs.promises.readFile(outputPath);
    return {
      buffer: compressedBuffer,
      mimetype: "video/mp4",
      ext: ".mp4",
      duration,
      originalSize: buffer.length,
      compressedSize: compressedBuffer.length,
    };
  } finally {
    await Promise.allSettled([
      fs.promises.unlink(inputPath),
      fs.promises.unlink(outputPath),
    ]);
  }
}

module.exports = {
  MAX_VIDEO_SECONDS,
  compressVideo,
};
