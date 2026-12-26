const express = require('express');
const { getLeads, createLead, updateLeadStatus } = require('../controllers/leadController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/', protect, getLeads);
router.post('/', protect, createLead);
router.patch('/:id', protect, updateLeadStatus);

module.exports = router;
