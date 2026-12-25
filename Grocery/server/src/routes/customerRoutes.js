const express = require('express');
const router = express.Router();
const customerController = require('../controllers/customerController');
const { authenticate, requireRole } = require('../middleware/auth');
const pointsRateLimit = require('../middleware/pointsRateLimit');

router.get('/lookup', authenticate, customerController.lookup);
router.get('/barcode/:barcode', authenticate, customerController.lookupBarcode);
router.get('/points', pointsRateLimit, customerController.pointsLookup);
router.get('/rewards', authenticate, requireRole('ADMIN'), customerController.listRewards);
router.post('/rewards', authenticate, requireRole('ADMIN'), customerController.createReward);
router.put('/rewards/:id', authenticate, requireRole('ADMIN'), customerController.updateReward);
router.delete('/rewards/:id', authenticate, requireRole('ADMIN'), customerController.deleteReward);
router.post('/redeem', authenticate, customerController.redeem);
router.post('/', authenticate, requireRole('ADMIN'), customerController.create);
router.get('/', authenticate, requireRole('ADMIN'), customerController.list);

module.exports = router;
