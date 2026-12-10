const router = require('express').Router();
const c = require('../controllers/expenseController');
const { memory, parseMultipartJson } = require('../middleware/upload');

const files = [memory.array('attachments', 5), parseMultipartJson];

router.get('/', c.listExpenses);
router.post('/', ...files, c.createExpense);
router.get('/:id', c.getExpense);
router.put('/:id', ...files, c.updateExpense);
router.post('/:id/correction', ...files, c.correctExpense);
router.delete('/:id', c.deleteExpense);
router.get('/:id/audit', c.auditLog);
router.get('/:id/attachments/:attId', c.downloadAttachment);

module.exports = router;
