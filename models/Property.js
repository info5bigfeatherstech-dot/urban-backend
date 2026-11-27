const mongoose = require("mongoose");

const propertySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    priceUnit: { type: String, enum: ["total", "monthly", "yearly"], default: "total" },
    pricePerSqFt: { type: Number, default: 0 },
    bhk: { type: Number, required: true, min: 1 },
    baths: { type: Number, default: 2, min: 1 },
    areaSqFt: { type: Number, required: true, min: 100 },
    locality: { type: String, required: true, trim: true },
    city: { type: String, default: "", trim: true },
    state: { type: String, required: true, trim: true, index: true },
    fullAddress: { type: String, default: "", trim: true },
    pincode: { type: String, default: "", trim: true },
    propertyType: { type: String, default: "Apartment / Flat" },
    postedBy: { type: String, default: "Owner" },
    posterName: { type: String, default: "UrbanNest Verified" },
    isVerified: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },
    isAvailable: { type: Boolean, default: true },
    possessionStatus: { type: String, default: "Ready to Move" },
    furnishingStatus: { type: String, default: "Semi-Furnished" },
    parking: { type: String, default: "" },
    balconies: { type: Number, default: 0, min: 0 },
    ownershipType: { type: String, default: "" },
    amenities: [{ type: String }],
    preferredTenants: { type: String, default: "" },
    pgSharingType: { type: String, default: "" },
    foodIncluded: { type: Boolean, default: false },
    petFriendly: { type: Boolean, default: false },
    nonVegAllowed: { type: Boolean, default: true },
    noticePeriod: { type: String, default: "" },
    images: [{ type: String }],
    videos: [{ type: String }],
    facing: { type: String, default: "North-East" },
    floor: { type: String, default: "3rd of 12 Floors" },
    listingType: { type: String, enum: ["buy", "rent", "pg"], default: "buy", index: true },
    rentDeposit: { type: Number },
    createdAgo: { type: String, default: "Just now" },
  },
  { timestamps: true }
);

propertySchema.index({ title: "text", locality: "text", city: "text", state: "text" });

module.exports = mongoose.model("Property", propertySchema);
