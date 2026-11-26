const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const cloudinary = require("cloudinary").v2;
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_CLOUD_NAME !== "your_cloud_name" &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_KEY !== "your_api_key" &&
      process.env.CLOUDINARY_API_SECRET &&
      process.env.CLOUDINARY_API_SECRET !== "your_api_secret"
  );
}

function isR2Configured() {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCOUNT_ID !== "your_r2_account_id" &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_ACCESS_KEY_ID !== "your_r2_access_key_id" &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_SECRET_ACCESS_KEY !== "your_r2_secret_access_key" &&
      process.env.R2_BUCKET_NAME &&
      process.env.R2_PUBLIC_URL
  );
}

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

let r2Client = null;
function getR2Client() {
  if (!r2Client) {
    r2Client = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return r2Client;
}

async function uploadToCloudinary(buffer, mimetype) {
  const base64 = `data:${mimetype};base64,${buffer.toString("base64")}`;
  const result = await cloudinary.uploader.upload(base64, {
    folder: "urbannest/properties",
  });
  return result.secure_url;
}

async function uploadToR2(buffer, mimetype, ext) {
  const key = `properties/prop-${crypto.randomUUID()}${ext}`;
  const client = getR2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      Body: buffer,
      ContentType: mimetype,
    })
  );
  const baseUrl = process.env.R2_PUBLIC_URL.replace(/\/+$/, "");
  return `${baseUrl}/${key}`;
}

function uploadToLocal(buffer, ext, req) {
  const uploadsDir = path.join(__dirname, "../uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const filename = `prop-${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(uploadsDir, filename), buffer);
  const baseUrl = `${req.protocol}://${req.get("host")}`;
  return `${baseUrl}/uploads/${filename}`;
}

/**
 * Routes compressed image uploads by environment:
 * - Production (NODE_ENV === "production"): Cloudflare R2 (falls back to Cloudinary or local if unconfigured)
 * - Development/Local: Cloudinary (falls back to local /uploads if unconfigured)
 */
async function uploadPropertyImage({ buffer, mimetype, ext, req }) {
  const isProd = process.env.NODE_ENV === "production";

  if (isProd) {
    if (isR2Configured()) {
      return uploadToR2(buffer, mimetype, ext);
    }
    if (isCloudinaryConfigured()) {
      return uploadToCloudinary(buffer, mimetype);
    }
    return uploadToLocal(buffer, ext, req);
  }

  if (isCloudinaryConfigured()) {
    return uploadToCloudinary(buffer, mimetype);
  }
  return uploadToLocal(buffer, ext, req);
}

module.exports = {
  isCloudinaryConfigured,
  isR2Configured,
  uploadToCloudinary,
  uploadToR2,
  uploadToLocal,
  uploadPropertyImage,
};
