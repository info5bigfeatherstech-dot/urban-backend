const mongoose = require("mongoose");

const DEFAULT_PROPERTY_TYPES = [
  "Apartment / Flat",
  "Independent House / Villa",
  "Builder Floor",
  "Villa",
  "House",
  "Penthouse",
  "Duplex",
  "1 RK",
  "Studio Apartment",
  "Serviced Apartment",
  "PG / Co-living",
  "Hostel / Shared Room",
  "Plot / Land",
  "Farmhouse",
  "Commercial Space",
  "Office Space",
  "Shop / Showroom",
];

const toSlug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

const DEFAULT_PROPERTY_TYPE_SLUGS = new Set(DEFAULT_PROPERTY_TYPES.map(toSlug));

const propertyTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

propertyTypeSchema.statics.DEFAULT_PROPERTY_TYPES = DEFAULT_PROPERTY_TYPES;
propertyTypeSchema.statics.toSlug = toSlug;
propertyTypeSchema.statics.isDefaultDoc = (doc) =>
  Boolean(doc?.isDefault || DEFAULT_PROPERTY_TYPE_SLUGS.has(doc?.slug));

module.exports = mongoose.model("PropertyType", propertyTypeSchema);
