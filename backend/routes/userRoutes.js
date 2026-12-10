const router = require('express').Router();
const c = require('../controllers/userController');
const g = require('../controllers/groupController');
const { memory } = require('../middleware/upload');
const { lookupLimiter } = require('../middleware/security');

router.patch('/me', c.updateMe);
router.post('/me/avatar', memory.single('avatar'), c.uploadAvatar);
router.patch('/me/onboarding', c.setOnboarding);
router.patch('/me/tour', c.setTour);
router.get('/me/dashboard', c.dashboard);
router.get('/me/export', c.exportData);
router.delete('/me', c.deleteMe);
router.get('/contacts', g.contacts);
router.post('/lookup', lookupLimiter, c.lookupContacts);

module.exports = router;
