const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const Admin = require("../models/Admin");
const Property = require("../models/Property");
const PropertyType = require("../models/PropertyType");
const {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} = require("../middleware/auth");
const { compressImage } = require("../utils/imageCompressor");
const { compressVideo } = require("../utils/videoCompressor");
const { uploadPropertyMedia } = require("../utils/storage");

const ALLOWED_IMAGE_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/avif": ".avif",
};

const ALLOWED_VIDEO_MIME = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/x-msvideo": ".avi",
  "video/x-matroska": ".mkv",
};

const MAX_IMAGES_PER_PROPERTY = 10;
const MAX_VIDEOS_PER_PROPERTY = 2;

const propertyInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(2).max(200),
  price: z.coerce.number().min(0),
  priceUnit: z.enum(["total", "monthly", "yearly"]).optional(),
  pricePerSqFt: z.coerce.number().min(0).optional(),
  bhk: z.coerce.number().int().min(1).max(20).default(2),
  baths: z.coerce.number().int().min(1).max(20).optional(),
  areaSqFt: z.coerce.number().min(100),
  locality: z.string().trim().min(1).max(150),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().min(1).max(100),
  fullAddress: z.string().trim().max(500).optional(),
  pincode: z.string().trim().max(20).optional(),
  propertyType: z.string().trim().min(1).max(100).optional(),
  postedBy: z.string().trim().max(50).optional(),
  posterName: z.string().trim().max(100).optional(),
  isVerified: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
  possessionStatus: z.string().trim().max(100).optional(),
  furnishingStatus: z.string().trim().max(100).optional(),
  parking: z.string().trim().max(100).optional(),
  balconies: z.coerce.number().int().min(0).max(20).optional(),
  ownershipType: z.string().trim().max(100).optional(),
  amenities: z.array(z.string().trim().min(1)).optional(),
  preferredTenants: z.string().trim().max(100).optional(),
  pgSharingType: z.string().trim().max(100).optional(),
  foodIncluded: z.boolean().optional(),
  petFriendly: z.boolean().optional(),
  nonVegAllowed: z.boolean().optional(),
  noticePeriod: z.string().trim().max(100).optional(),
  images: z
    .array(z.string().trim().min(1))
    .max(MAX_IMAGES_PER_PROPERTY, `Maximum ${MAX_IMAGES_PER_PROPERTY} images allowed per property`)
    .optional(),
  videos: z
    .array(z.string().trim().min(1))
    .max(MAX_VIDEOS_PER_PROPERTY, `Maximum ${MAX_VIDEOS_PER_PROPERTY} videos allowed per property`)
    .optional(),
  facing: z.string().trim().max(50).optional(),
  floor: z.string().trim().max(50).optional(),
  listingType: z.enum(["buy", "rent", "pg"]).optional(),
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

async function login(req, res) {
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
}

async function refresh(req, res) {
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
}

async function logout(req, res) {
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
}

function getMe(req, res) {
  res.json({ authenticated: true, admin: req.admin });
}

async function createProperty(req, res) {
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
}

async function updateProperty(req, res) {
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
}

async function deleteProperty(req, res) {
  try {
    const deleted = await Property.findOneAndDelete({ id: req.params.id }).lean();
    if (!deleted) {
      return res.status(404).json({ message: "Property not found" });
    }
    res.json({ message: "Property deleted", id: req.params.id });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

function calcSavedPercent(originalSize, compressedSize) {
  if (!originalSize || originalSize <= 0) return 0;
  return Math.max(0, Math.round(((originalSize - compressedSize) / originalSize) * 100));
}

async function uploadImage(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No image file provided" });
    }

    const { buffer, mimetype, ext, originalSize, compressedSize } = await compressImage(
      req.file.buffer
    );
    const url = await uploadPropertyMedia({ buffer, mimetype, ext, req, kind: "image" });

    res.json({
      url,
      originalSize,
      compressedSize,
      savedPercent: calcSavedPercent(originalSize, compressedSize),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function uploadImages(req, res) {
  try {
    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ message: "No image files provided" });
    }
    if (files.length > MAX_IMAGES_PER_PROPERTY) {
      return res
        .status(400)
        .json({ message: `Maximum ${MAX_IMAGES_PER_PROPERTY} images allowed` });
    }

    const urls = await Promise.all(
      files.map(async (file) => {
        const { buffer, mimetype, ext } = await compressImage(file.buffer);
        return uploadPropertyMedia({ buffer, mimetype, ext, req, kind: "image" });
      })
    );

    res.json({ urls });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function uploadVideo(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No video file provided" });
    }

    const inputExt = ALLOWED_VIDEO_MIME[req.file.mimetype] || ".mp4";
    const { buffer, mimetype, ext, duration, originalSize, compressedSize } =
      await compressVideo(req.file.buffer, inputExt);
    const url = await uploadPropertyMedia({ buffer, mimetype, ext, req, kind: "video" });

    res.json({
      url,
      duration: Number(duration.toFixed(1)),
      originalSize,
      compressedSize,
      savedPercent: calcSavedPercent(originalSize, compressedSize),
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ message: err.message });
  }
}

async function createPropertyType(req, res) {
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
      $or: [
        { slug },
        { name: new RegExp(`^${rawName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
      ],
    });
    if (existing) {
      return res.status(409).json({ message: "Property type already exists" });
    }

    const created = await PropertyType.create({ name: rawName, slug });
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

async function deletePropertyType(req, res) {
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
}

module.exports = {
  ALLOWED_IMAGE_MIME,
  ALLOWED_VIDEO_MIME,
  MAX_IMAGES_PER_PROPERTY,
  MAX_VIDEOS_PER_PROPERTY,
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
};
