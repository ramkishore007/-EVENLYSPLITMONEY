const router = require('express').Router();
const c = require('../controllers/groupController');
const r = require('../controllers/reminderController');
const { memory } = require('../middleware/upload');

router.get('/', c.listGroups);
router.post('/', c.createGroup);
router.get('/invite/:code', c.previewInvite);
router.post('/join/:code', c.joinByCode);
router.get('/:id', c.getGroup);
router.patch('/:id', c.updateGroup);
router.post('/:id/members', c.addMember);
router.post('/:id/members/bulk', c.addMembersBulk);
router.get('/:id/members/:userId', c.memberProfile);
router.delete('/:id/members/:userId', c.removeMember);
router.put('/:id/host', c.transferHost);
router.put('/:id/photo', memory.single('image'), c.uploadGroupImage('photo'));
router.delete('/:id/photo', c.removeGroupImage('photo'));
router.put('/:id/cover', memory.single('image'), c.uploadGroupImage('cover'));
router.delete('/:id/cover', c.removeGroupImage('cover'));
router.put('/:id/cover-preset', c.setCoverPreset);
router.post('/:id/members/:userId/request-upi', c.requestUpi);
router.get('/:id/auto-reminder', r.getAutoReminder);
router.put('/:id/auto-reminder', r.saveAutoReminder);
router.put('/:id/pin', c.pinGroup);
router.get('/:id/tracker', c.tracker);
router.get('/:id/settlement-summary', c.settlementSummary);

module.exports = router;
