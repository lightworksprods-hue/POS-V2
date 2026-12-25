const express = require('express');
const router = express.Router();
const controller = require('../controllers/creditController');
const { authenticate, requireRole } = require('../middleware/auth');

router.use(authenticate, requireRole('ADMIN', 'CASHIER'));
router.get('/', controller.list);
router.post('/', controller.create);
router.post('/:id/payments', controller.pay);
router.post('/:id/mark-paid', controller.markPaid);

module.exports = router;
