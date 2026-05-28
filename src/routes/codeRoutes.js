const express = require("express");
const router = express.Router();
const codeController = require("../controllers/codeController");
const { isAuthenticated } = require("../middlewares/authMiddleware");

router.post("/security", isAuthenticated, codeController.analyzeCode);
router.post("/query", isAuthenticated, codeController.getQueryAboutCode);

module.exports = router;
