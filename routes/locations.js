const express = require("express");
const State = require("../models/State");
const City = require("../models/City");
const Locality = require("../models/Locality");
const Property = require("../models/Property");
const PropertyType = require("../models/PropertyType");

const router = express.Router();

// GET /api/v1/states
router.get("/states", async (_req, res) => {
  try {
    const states = await State.find().sort({ name: 1 }).lean();
    res.json(states);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/v1/cities/popular
router.get("/cities/popular", async (_req, res) => {
  try {
    const cities = await City.find({ isPopular: true }).lean();
    res.json(cities);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/v1/cities
router.get("/cities", async (_req, res) => {
  try {
    const cities = await City.find().lean();
    res.json(cities);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/v1/localities/trending
router.get("/localities/trending", async (req, res) => {
  try {
    const { city } = req.query;
    const filter = city && city !== "all" ? { citySlug: String(city) } : {};
    let localities = await Locality.find(filter).lean();
    if (localities.length === 0 && city) {
      localities = await Locality.find().lean();
    }
    res.json(localities);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/v1/localities (dynamically derived from live Property documents)
router.get("/localities", async (req, res) => {
  try {
    const { city, q } = req.query;
    const match = {};
    if (city && city !== "all") {
      const normalized = String(city).replace(/-/g, " ").trim();
      const regex = new RegExp(normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      match.$or = [{ state: regex }, { city: regex }];
    }
    if (q) {
      const qRegex = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      match.locality = qRegex;
    }

    const props = await Property.find(match)
      .select("locality city state pricePerSqFt propertyType")
      .lean();

    const grouped = new Map();
    for (const p of props) {
      const key = `${p.locality}__${p.state}`;
      if (!grouped.has(key)) {
        grouped.set(key, {
          id: key.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          name: p.locality,
          cityName: `${p.state}${p.city && p.city !== p.state ? ` (${p.city})` : ""}`,
          citySlug: String(p.state).toLowerCase().replace(/\s+/g, "-"),
          totalPricePerSqFt: p.pricePerSqFt || 0,
          propertyCount: 1,
          popularFor: p.propertyType || "Residential",
        });
      } else {
        const entry = grouped.get(key);
        entry.totalPricePerSqFt += p.pricePerSqFt || 0;
        entry.propertyCount += 1;
      }
    }

    const localities = Array.from(grouped.values()).map((item) => ({
      id: item.id,
      name: item.name,
      cityName: item.cityName,
      citySlug: item.citySlug,
      avgPricePerSqFt: Math.round(item.totalPricePerSqFt / item.propertyCount),
      yoyGrowth: 0,
      popularFor: `${item.propertyCount} ${item.propertyCount === 1 ? "listing" : "listings"}`,
      propertyCount: item.propertyCount,
    }));

    res.json(localities);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/v1/property-types
router.get("/property-types", async (_req, res) => {
  try {
    let types = await PropertyType.find().sort({ createdAt: 1 }).lean();
    if (types.length === 0) {
      const seedDocs = PropertyType.DEFAULT_PROPERTY_TYPES.map((name) => ({
        name,
        slug: PropertyType.toSlug(name),
        isDefault: true,
      }));
      await PropertyType.insertMany(seedDocs);
      types = await PropertyType.find().sort({ createdAt: 1 }).lean();
    }
    const normalized = types.map((t) => ({
      ...t,
      isDefault: PropertyType.isDefaultDoc(t),
    }));
    res.json(normalized);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
