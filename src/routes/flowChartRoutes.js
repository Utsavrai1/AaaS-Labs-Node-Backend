const express = require('express');
const router = express.Router();
const flowchartController = require('../controllers/flowChartController');
const { isAuthenticated } = require('../middlewares/authMiddleware');

router.post('/generate', isAuthenticated, flowchartController.createFlowchart);

module.exports = router;
