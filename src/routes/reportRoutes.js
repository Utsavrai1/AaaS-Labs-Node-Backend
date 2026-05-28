const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { isAuthenticated } = require('../middlewares/authMiddleware');

router.get('/', isAuthenticated, reportController.getAllReports);
router.get('/trends', isAuthenticated, reportController.getTrends);
router.get('/workflow/:workflowId', isAuthenticated, reportController.getReportsByWorkflow);
router.post('/trigger/:workflowId', isAuthenticated, reportController.triggerExecution);
router.get('/:id', isAuthenticated, reportController.getReportById);

module.exports = router;
