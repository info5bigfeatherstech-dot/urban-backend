require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = rateLimit;
const Sentry = require("@sentry/node");
const logger = require("./utils/logger");
const { connectDB } = require("./config/db");
const locationRoutes = require("./routes/locations");
const propertyRoutes = require("./routes/properties");
const adminRoutes = require("./routes/admin");

if (!process.env.JWT_SECRET) {
  logger.error("FATAL: JWT_SECRET environment variable is missing");
  process.exit(1);
}

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || "development",
    tracesSampleRate: 0.2,
  });
}

const app = express();
const PORT = process.env.PORT || 5000;
const isProd = process.env.NODE_ENV === "production";

// Trust reverse proxy / Cloudflare (CF-Connecting-IP, X-Forwarded-For, X-Forwarded-Proto)
app.set("trust proxy", 1);

// Extract real client IP behind Cloudflare when present
const getClientIp = (req) =>
  req.headers["cf-connecting-ip"] ||
  req.ip ||
  req.socket?.remoteAddress ||
  "unknown";

const rateLimitKeyGenerator = (req) => {
  const cfIp = req.headers["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp.trim()) {
    return ipKeyGenerator(cfIp.trim());
  }
  return ipKeyGenerator(req.ip || "127.0.0.1");
};

// Security headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

// Strict CORS allowlist
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

// HTTP request logging via morgan -> structured logger
morgan.token("cf-ray", (req) => req.headers["cf-ray"] || "-");
morgan.token("client-ip", (req) => getClientIp(req));
app.use(
  morgan(":client-ip :method :url :status :response-time ms cf-ray=:cf-ray", {
    stream: { write: (msg) => logger.http(msg) },
  })
);

app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));

// General API rate limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  message: { message: "Too many requests, please try again later." },
});
app.use("/api/v1", apiLimiter);

// Strict rate limiter for admin login
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKeyGenerator,
  message: { message: "Too many login attempts. Please try again in 15 minutes." },
});
app.use("/api/v1/admin/login", loginLimiter);

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.get("/api/v1/health", (_req, res) => {
  res.json({ status: "ok", service: "urbannest-backend" });
});

app.use("/api/v1", locationRoutes);
app.use("/api/v1/properties", propertyRoutes);
app.use("/api/v1/admin", adminRoutes);

if (process.env.SENTRY_DSN && typeof Sentry.setupExpressErrorHandler === "function") {
  Sentry.setupExpressErrorHandler(app);
}

// Global error handler (avoid leaking internal errors in production)
app.use((err, req, res, _next) => {
  logger.error(err.message || "Unhandled error", {
    path: req.originalUrl,
    method: req.method,
    ...(isProd ? {} : { stack: err.stack }),
  });
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    message: isProd && status >= 500 ? "Internal server error" : err.message || "Error",
  });
});

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      logger.info(`UrbanNest backend listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    logger.error("Failed to connect to MongoDB", { error: err.message });
    process.exit(1);
  });
