const express = require("express");
const {
  getStates,
  getPopularCities,
  getCities,
  getTrendingLocalities,
  getLocalities,
  getPropertyTypes,
} = require("../controllers/locationController");

const router = express.Router();

router.get("/states", getStates);
router.get("/cities/popular", getPopularCities);
router.get("/cities", getCities);
router.get("/localities/trending", getTrendingLocalities);
router.get("/localities", getLocalities);
router.get("/property-types", getPropertyTypes);

module.exports = router;
