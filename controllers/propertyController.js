const Property = require("../models/Property");

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildPropertyQuery(queryParams) {
  const {
    listingType,
    tab,
    state,
    city,
    bhk,
    type,
    minBudget,
    maxBudget,
    featured,
    status,
    q,
    localities,
    filters,
    furnishing,
    parking,
  } = queryParams;

  const filter = {};

  const effectiveListing =
    listingType || (tab === "rent" ? "rent" : tab === "buy" ? "buy" : undefined);
  if (effectiveListing && effectiveListing !== "all") {
    filter.listingType = effectiveListing;
  }

  if (featured === "true") {
    filter.isFeatured = true;
  }

  if (status === "ready") {
    filter.possessionStatus = /Ready to Move/i;
  }

  const locationInput = state || (city && city !== "all" ? city : "");
  if (locationInput) {
    const normalized = String(locationInput).replace(/-/g, " ").trim();
    const regex = new RegExp(escapeRegex(normalized), "i");
    filter.$or = [{ state: regex }, { city: regex }];
  }

  if (type && type !== "All Residential" && type !== "All Commercial") {
    const parts = String(type)
      .split("/")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      filter.propertyType = {
        $in: parts.map((p) => new RegExp(escapeRegex(p), "i")),
      };
    } else {
      filter.propertyType = new RegExp(escapeRegex(type), "i");
    }
  }

  if (bhk && bhk !== "all") {
    const bhkValues = String(bhk)
      .split(",")
      .map((item) => {
        const match = item.match(/\d+/);
        return match ? Number(match[0]) : null;
      })
      .filter((v) => v !== null);

    if (String(bhk).includes("5+")) {
      filter.bhk = { $gte: 5 };
    } else if (bhkValues.length > 0) {
      filter.bhk = { $in: bhkValues };
    }
  }

  if (minBudget || maxBudget) {
    filter.price = {};
    if (minBudget) filter.price.$gte = Number(minBudget);
    if (maxBudget) filter.price.$lte = Number(maxBudget);
  }

  if (localities) {
    const locList = String(localities)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => new RegExp(escapeRegex(s), "i"));
    if (locList.length > 0) {
      filter.locality = { $in: locList };
    }
  }

  if (filters) {
    const quickList = String(filters)
      .split(",")
      .map((s) => s.trim().toLowerCase());
    if (quickList.includes("ready to move")) {
      filter.possessionStatus = /Ready to Move/i;
    }
    if (quickList.includes("under ₹50 l")) {
      filter.price = {
        ...(filter.price || {}),
        $lte: Math.min(filter.price?.$lte || 5000000, 5000000),
      };
    }
    if (quickList.includes("rera approved")) {
      filter.isVerified = true;
    }
    if (quickList.includes("owner properties")) {
      filter.postedBy = /Owner/i;
    }
  }

  if (furnishing && furnishing !== "all") {
    filter.furnishingStatus = new RegExp(`^${escapeRegex(String(furnishing).trim())}$`, "i");
  }

  if (parking && parking !== "all") {
    filter.parking = new RegExp(escapeRegex(String(parking).trim()), "i");
  }

  if (q) {
    const regex = new RegExp(escapeRegex(String(q).trim()), "i");
    const searchCond = [{ title: regex }, { locality: regex }, { city: regex }, { state: regex }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
      delete filter.$or;
    } else {
      filter.$or = searchCond;
    }
  }

  return filter;
}

async function getReadyToMoveProperties(req, res) {
  try {
    const { city } = req.query;
    const query = buildPropertyQuery({ city, status: "ready" });
    let list = await Property.find(query).sort({ createdAt: -1 }).lean();
    if (list.length === 0 && city) {
      list = await Property.find({ possessionStatus: /Ready to Move/i })
        .sort({ createdAt: -1 })
        .limit(12)
        .lean();
    }
    res.json(list);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function getProperties(req, res) {
  try {
    const query = buildPropertyQuery(req.query);
    const properties = await Property.find(query).sort({ isFeatured: -1, createdAt: -1 }).lean();
    res.json(properties);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function getPropertyById(req, res) {
  try {
    const property = await Property.findOne({ id: req.params.id }).lean();
    if (!property) {
      return res.status(404).json({ message: "Property not found" });
    }
    res.json(property);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

module.exports = {
  getReadyToMoveProperties,
  getProperties,
  getPropertyById,
};
