const router = require('express').Router();
const c = require('../controllers/groupController');

router.get('/', c.listGroups);
router.post('/', c.createGroup);
router.get('/invite/:code', c.previewInvite);
router.post('/join/:code', c.joinByCode);
router.get('/:id', c.getGroup);
router.patch('/:id', c.updateGroup);
router.post('/:id/members', c.addMember);
router.post('/:id/members/bulk', c.addMembersBulk);
router.delete('/:id/members/:userId', c.removeMember);
router.put('/:id/pin', c.pinGroup);
router.get('/:id/tracker', c.tracker);
router.get('/:id/settlement-summary', c.settlementSummary);

module.exports = router;
