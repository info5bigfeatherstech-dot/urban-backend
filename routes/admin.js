const express = require("express");
const multer = require("multer");
const { requireAdmin } = require("../middleware/auth");
const {
  ALLOWED_IMAGE_MIME,
  ALLOWED_VIDEO_MIME,
  MAX_IMAGES_PER_PROPERTY,
  login,
  refresh,
  logout,
  getMe,
  createProperty,
  updateProperty,
  deleteProperty,
  uploadImage,
  uploadImages,
  uploadVideo,
  createPropertyType,
  deletePropertyType,
} = require("../controllers/adminController");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME[file.mimetype]) {
      return cb(null, true);
    }
    return cb(new Error("Only JPEG, PNG, WEBP, and AVIF images are allowed"));
  },
});

const uploadVideoMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_VIDEO_MIME[file.mimetype]) {
      return cb(null, true);
    }
    return cb(new Error("Only MP4, WEBM, MOV, AVI, and MKV videos are allowed"));
  },
});

// Auth routes
router.post("/login", login);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.get("/me", requireAdmin, getMe);

// Property management routes
router.post("/properties", requireAdmin, createProperty);
router.patch("/properties/:id", requireAdmin, updateProperty);
router.delete("/properties/:id", requireAdmin, deleteProperty);

// Media upload routes
router.post("/upload", requireAdmin, upload.single("image"), uploadImage);
router.post(
  "/upload-images",
  requireAdmin,
  upload.array("images", MAX_IMAGES_PER_PROPERTY),
  uploadImages
);
router.post(
  "/upload-video",
  requireAdmin,
  uploadVideoMiddleware.single("video"),
  uploadVideo
);

// Property type management routes
router.post("/property-types", requireAdmin, createPropertyType);
router.delete("/property-types/:id", requireAdmin, deletePropertyType);

module.exports = router;
