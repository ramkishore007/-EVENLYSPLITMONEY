const router = require('express').Router();
const c = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const { otpRequestLimiter, authLimiter } = require('../middleware/security');

router.get('/providers', c.providers);
router.post('/otp/request', otpRequestLimiter, c.requestOtp);
router.post('/otp/verify', authLimiter, c.verifyOtp);
router.post('/firebase', authLimiter, c.firebaseLogin);
router.post('/google', authLimiter, c.google);
router.post('/apple', authLimiter, c.apple);
router.get('/me', requireAuth, c.me);

module.exports = router;
