const express = require("express");
const multer = require("multer");
const { requireAdmin } = require("../middleware/auth");
const {
  ALLOWED_IMAGE_MIME,
  login,
  refresh,
  logout,
  getMe,
  createProperty,
  updateProperty,
  deleteProperty,
  uploadImage,
  createPropertyType,
  deletePropertyType,
} = require("../controllers/adminController");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME[file.mimetype]) {
      return cb(null, true);
    }
    return cb(new Error("Only JPEG, PNG, WEBP, and AVIF images are allowed"));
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

// Media upload route
router.post("/upload", requireAdmin, upload.single("image"), uploadImage);

// Property type management routes
router.post("/property-types", requireAdmin, createPropertyType);
router.delete("/property-types/:id", requireAdmin, deletePropertyType);

module.exports = router;
