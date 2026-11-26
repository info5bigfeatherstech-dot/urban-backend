const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const cloudinary = require("cloudinary").v2;
const { z } = require("zod");
const Admin = require("../models/Admin");
const Property = require("../models/Property");
const PropertyType = require("../models/PropertyType");
const {
  requireAdmin,
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} = require("../middleware/auth");

const router = express.Router();

const ALLOWED_IMAGE_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/avif": ".avif",
};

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

const propertyInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(2).max(200),
  price: z.coerce.number().min(0),
  pricePerSqFt: z.coerce.number().min(0).optional(),
  bhk: z.coerce.number().int().min(1).max(20).default(2),
  baths: z.coerce.number().int().min(1).max(20).optional(),
  areaSqFt: z.coerce.number().min(100),
  locality: z.string().trim().min(1).max(150),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().min(1).max(100),
  propertyType: z.string().trim().min(1).max(100).optional(),
  postedBy: z.string().trim().max(50).optional(),
  posterName: z.string().trim().max(100).optional(),
  isVerified: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  possessionStatus: z.string().trim().max(100).optional(),
  furnishingStatus: z.string().trim().max(100).optional(),
  images: z.array(z.string().trim().min(1)).optional(),
  facing: z.string().trim().max(50).optional(),
  floor: z.string().trim().max(50).optional(),
  listingType: z.enum(["buy", "rent"]).optional(),
  rentDeposit: z.coerce.number().min(0).optional(),
});

const propertyUpdateSchema = propertyInputSchema.partial();

const isProd = process.env.NODE_ENV === "production";
const refreshSecret = () => process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;

const hashToken = (token) =>
  crypto.createHash("sha256").update(String(token)).digest("hex");

const accessCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: isProd,
  path: "/",
  maxAge: 15 * 60 * 1000,
};

const refreshCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: isProd,
  path: "/api/v1/admin",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

async function issueTokensAndCookies(res, admin) {
  const payload = {
    id: admin._id.toString(),
    email: admin.email,
    role: admin.role,
  };

  const accessToken = jwt.sign(
    { ...payload, type: "access" },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m" }
  );

  const refreshToken = jwt.sign(
    { ...payload, type: "refresh", jti: crypto.randomUUID() },
    refreshSecret(),
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d" }
  );

  admin.refreshTokenHash = hashToken(refreshToken);
  await admin.save();

  res.cookie(ACCESS_COOKIE_NAME, accessToken, accessCookieOptions);
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions);
}

if (
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET
) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

// POST /api/v1/admin/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const admin = await Admin.findOne({ email: String(email).toLowerCase().trim() });
    if (!admin) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const isMatch = await bcrypt.compare(String(password), admin.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    await issueTokensAndCookies(res, admin);
    res.json({
      authenticated: true,
      admin: {
        email: admin.email,
        name: admin.name,
        role: admin.role,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/admin/refresh
router.post("/refresh", async (req, res) => {
  try {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!refreshToken) {
      return res.status(401).json({ message: "Unauthorized: Missing refresh token" });
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, refreshSecret());
    } catch {
      return res.status(401).json({ message: "Unauthorized: Invalid or expired refresh token" });
    }

    if (decoded.type !== "refresh" || decoded.role !== "admin") {
      return res.status(401).json({ message: "Unauthorized: Invalid refresh token" });
    }

    const admin = await Admin.findById(decoded.id);
    if (!admin || !admin.refreshTokenHash || admin.refreshTokenHash !== hashToken(refreshToken)) {
      return res.status(401).json({ message: "Unauthorized: Refresh token revoked" });
    }

    await issueTokensAndCookies(res, admin);
    res.json({
      authenticated: true,
      admin: {
        email: admin.email,
        name: admin.name,
        role: admin.role,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/admin/logout
router.post("/logout", async (req, res) => {
  try {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (refreshToken) {
      try {
        const decoded = jwt.verify(refreshToken, refreshSecret());
        await Admin.findByIdAndUpdate(decoded.id, { $set: { refreshTokenHash: null } });
      } catch {
        // Ignore invalid/expired token on logout
      }
    }
  } finally {
    res.clearCookie(ACCESS_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
    });
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/api/v1/admin",
    });
  }
  res.json({ message: "Logged out" });
});

// GET /api/v1/admin/me
router.get("/me", requireAdmin, (req, res) => {
  res.json({ authenticated: true, admin: req.admin });
});

// POST /api/v1/admin/properties
router.post("/properties", requireAdmin, async (req, res) => {
  try {
    const parsed = propertyInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        message: parsed.error.issues[0]?.message || "Invalid property payload",
      });
    }
    const payload = parsed.data;
    const id = payload.id || `prop-${crypto.randomUUID().slice(0, 8)}`;
    const areaSqFt = payload.areaSqFt;
    const price = payload.price;
    const pricePerSqFt = payload.pricePerSqFt ?? Math.round(price / areaSqFt);

    const created = await Property.create({
      ...payload,
      id,
      price,
      areaSqFt,
      pricePerSqFt,
      baths: payload.baths ?? payload.bhk,
      images:
        payload.images && payload.images.length > 0
          ? payload.images
          : [
              "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=800&auto=format&fit=crop&q=80",
            ],
      createdAgo: "Just now",
    });

    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PATCH /api/v1/admin/properties/:id
router.patch("/properties/:id", requireAdmin, async (req, res) => {
  try {
    const parsed = propertyUpdateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        message: parsed.error.issues[0]?.message || "Invalid update payload",
      });
    }
    const updated = await Property.findOneAndUpdate(
      { id: req.params.id },
      { $set: parsed.data },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ message: "Property not found" });
    }
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/v1/admin/properties/:id
router.delete("/properties/:id", requireAdmin, async (req, res) => {
  try {
    const deleted = await Property.findOneAndDelete({ id: req.params.id }).lean();
    if (!deleted) {
      return res.status(404).json({ message: "Property not found" });
    }
    res.json({ message: "Property deleted", id: req.params.id });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/admin/upload
router.post("/upload", requireAdmin, upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No image file provided" });
    }

    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      process.env.CLOUDINARY_CLOUD_NAME === "your_cloud_name"
    ) {
      const uploadsDir = path.join(__dirname, "../uploads");
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }
      const ext = ALLOWED_IMAGE_MIME[req.file.mimetype] || ".jpg";
      const filename = `prop-${crypto.randomUUID()}${ext}`;
      fs.writeFileSync(path.join(uploadsDir, filename), req.file.buffer);
      const baseUrl = `${req.protocol}://${req.get("host")}`;
      return res.json({ url: `${baseUrl}/uploads/${filename}` });
    }

    const base64 = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
    const result = await cloudinary.uploader.upload(base64, {
      folder: "urbannest/properties",
    });

    res.json({ url: result.secure_url });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/v1/admin/property-types
router.post("/property-types", requireAdmin, async (req, res) => {
  try {
    const rawName = String(req.body?.name || "").trim();
    if (!rawName) {
      return res.status(400).json({ message: "Property type name is required" });
    }
    const slug = rawName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const existing = await PropertyType.findOne({
      $or: [{ slug }, { name: new RegExp(`^${rawName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }],
    });
    if (existing) {
      return res.status(409).json({ message: "Property type already exists" });
    }

    const created = await PropertyType.create({ name: rawName, slug });
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/v1/admin/property-types/:id
router.delete("/property-types/:id", requireAdmin, async (req, res) => {
  try {
    const existing = await PropertyType.findById(req.params.id).lean();
    if (!existing) {
      return res.status(404).json({ message: "Property type not found" });
    }
    if (PropertyType.isDefaultDoc(existing)) {
      return res
        .status(403)
        .json({ message: "Default property types cannot be deleted" });
    }
    await PropertyType.findByIdAndDelete(req.params.id);
    res.json({ message: "Property type deleted", id: req.params.id });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
