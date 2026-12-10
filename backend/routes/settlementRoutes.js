const router = require('express').Router();
const payments = require('../controllers/paymentController');
const groups = require('../controllers/groupController');

// Live balances for the signed-in user (owe / owed / edges / payments in flight)
router.get('/balances', payments.balances);
// Settlement summary + history for one group
router.get('/settlements/:id', (req, res, next) => groups.settlementSummary(req, res, next));

module.exports = router;
