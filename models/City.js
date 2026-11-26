const mongoose = require("mongoose");

const citySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    state: { type: String, required: true, trim: true },
    propertyCount: { type: Number, default: 0 },
    image: { type: String, required: true },
    isPopular: { type: Boolean, default: true },
    popularLocalities: [{ type: String }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("City", citySchema);
