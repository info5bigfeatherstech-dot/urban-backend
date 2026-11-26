const mongoose = require("mongoose");

const stateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    type: { type: String, enum: ["State", "UT"], default: "State" },
    hubCity: { type: String, required: true, trim: true },
    propertyCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("State", stateSchema);
