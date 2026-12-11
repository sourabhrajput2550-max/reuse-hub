const router = require('express').Router();

router.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
router.use('/auth', require('./auth'));
router.use('/ngos', require('./ngos'));
router.use('/donations', require('./donations'));
router.use('/notifications', require('./notifications'));
router.use('/admin', require('./admin'));

module.exports = router;
