const mongoose = require("mongoose");

const localitySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    cityName: { type: String, required: true, trim: true },
    citySlug: { type: String, required: true, trim: true },
    avgPricePerSqFt: { type: Number, default: 0 },
    yoyGrowth: { type: Number, default: 0 },
    popularFor: { type: String, default: "" },
    propertyCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Locality", localitySchema);
