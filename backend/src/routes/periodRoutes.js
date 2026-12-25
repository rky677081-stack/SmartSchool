const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  listPeriods,
  createPeriod,
  updatePeriod,
  deletePeriod,
} = require('../controllers/periodController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);

router.get('/', listPeriods);
router.post('/', adminRoles, createPeriod);
router.put('/:id', adminRoles, updatePeriod);
router.delete('/:id', adminRoles, deletePeriod);

module.exports = router;
