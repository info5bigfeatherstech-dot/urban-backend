const express = require("express");
const {
  getReadyToMoveProperties,
  getProperties,
  getPropertyById,
} = require("../controllers/propertyController");

const router = express.Router();

router.get("/ready-to-move", getReadyToMoveProperties);
router.get("/", getProperties);
router.get("/:id", getPropertyById);

module.exports = router;
