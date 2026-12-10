const router = require('express').Router();
const c = require('../controllers/userController');

router.get('/', c.getPreferences);
router.patch('/', c.updatePreferences);

module.exports = router;
