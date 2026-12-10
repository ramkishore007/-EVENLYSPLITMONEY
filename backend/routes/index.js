const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const misc = require('./miscRoutes');

router.get('/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

router.use('/auth', require('./authRoutes'));
// Admin dashboard API – its own authentication (email + password, separate JWT secret) and RBAC
router.use('/admin', require('./adminRoutes'));

// Everything below requires a valid JWT
router.use(requireAuth);
router.use('/users', require('./userRoutes'));
router.use('/preferences', require('./preferenceRoutes'));
router.use('/groups', require('./groupRoutes'));
router.use('/expenses', require('./expenseRoutes'));
router.use('/payments', require('./paymentRoutes'));
router.use('/', require('./settlementRoutes'));
router.use('/activity', misc.activityRouter);
router.use('/rewards', misc.rewardRouter);
router.use('/notifications', misc.notificationRouter);
router.use('/chats', misc.chatRouter);
router.use('/reminders', misc.reminderRouter);
router.use('/uploads', misc.uploadRouter);

module.exports = router;
