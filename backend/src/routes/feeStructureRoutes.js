const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const { createStructure, getStructures, getStructureById, updateStructure, updateStructureStatus } = require('../controllers/feeStructureController');

const router = express.Router();
router.use(protect, requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN));

router.post('/', createStructure);
router.get('/', getStructures);
router.get('/:id', getStructureById);
router.put('/:id', updateStructure);
router.patch('/:id/status', updateStructureStatus);

module.exports = router;
