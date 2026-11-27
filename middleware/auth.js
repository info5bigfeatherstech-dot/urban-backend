const jwt = require("jsonwebtoken");

const ACCESS_COOKIE_NAME = "urbannest_access_token";
const REFRESH_COOKIE_NAME = "urbannest_refresh_token";

function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader.split(" ")[1]
      : null;
  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME] || null;
  const token = cookieToken || bearerToken;

  if (!token) {
    return res
      .status(401)
      .json({ message: "Unauthorized: Missing access token" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.type && decoded.type !== "access") {
      return res
        .status(401)
        .json({ message: "Unauthorized: Invalid token type" });
    }
    if (decoded.role !== "admin") {
      return res
        .status(403)
        .json({ message: "Forbidden: Admin access required" });
    }
    req.admin = decoded;
    next();
  } catch {
    return res
      .status(401)
      .json({ message: "Unauthorized: Invalid or expired access token" });
  }
}

module.exports = { requireAdmin, ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME };
