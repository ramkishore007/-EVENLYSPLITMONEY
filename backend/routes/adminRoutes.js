const router = require('express').Router();
const c = require('../controllers/adminController');
const { requireAdmin, permit } = require('../middleware/adminAuth');
const { adminLoginLimiter } = require('../middleware/security');

// Public
router.post('/auth/login', adminLoginLimiter, c.login);

// Everything below needs an admin session; each route also checks the role's permission
router.use(requireAdmin);
router.get('/auth/me', c.me);
router.post('/auth/logout', c.logout);
router.post('/auth/password', c.changePassword);

router.get('/stats', permit('stats:read'), c.stats);

router.get('/users', permit('users:read'), c.listUsers);
router.get('/users/:id', permit('users:read'), c.getUser);
router.patch('/users/:id', permit('users:edit'), c.updateUser);
router.patch('/users/:id/status', permit('users:suspend'), c.setUserStatus);
router.post('/users/:id/logout', permit('users:logout'), c.forceLogout);
router.delete('/users/:id', permit('users:delete'), c.deleteUser);

router.get('/groups', permit('groups:read'), c.listGroups);
router.get('/groups/:id', permit('groups:read'), c.getGroup);

router.get('/transactions', permit('transactions:read'), c.listTransactions);
router.get('/transactions/export', permit('transactions:export'), c.exportTransactions);
router.get('/payouts', permit('payouts:read'), c.listPayouts);
router.post('/payouts/mark', permit('payouts:manage'), c.markPaidOut);

router.get('/reports', permit('reports:read'), c.reports);
router.get('/reports/export', permit('reports:export'), c.exportReport);

router.get('/admins', permit('admins:manage'), c.listAdmins);
router.post('/admins', permit('admins:manage'), c.createAdmin);
router.patch('/admins/:id', permit('admins:manage'), c.updateAdmin);

router.get('/audit', permit('audit:read'), c.auditLog);

module.exports = router;
