const express = require('express');
const router = express.Router();
const assetController = require('../controllers/assetController');
const { isAuthenticated } = require('../middlewares/authMiddleware');

router.get('/',       isAuthenticated, assetController.getAssets);
router.post('/',      isAuthenticated, assetController.createAsset);
router.put('/:id',    isAuthenticated, assetController.updateAsset);
router.delete('/:id', isAuthenticated, assetController.deleteAsset);

module.exports = router;
