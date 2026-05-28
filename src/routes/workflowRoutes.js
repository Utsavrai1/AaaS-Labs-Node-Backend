const express = require('express');
const router = express.Router();
const workflowController = require('../controllers/workflowController');
const { isAuthenticated } = require('../middlewares/authMiddleware');

router.get('/', isAuthenticated, workflowController.getAllWorkflows);
router.get('/:id', isAuthenticated, workflowController.getWorkflowById);
router.post('/', isAuthenticated, workflowController.createWorkflow);
router.put('/:username/:id', isAuthenticated, workflowController.updateWorkflow);
router.delete('/:id', isAuthenticated, workflowController.deleteWorkflow);

module.exports = router;
