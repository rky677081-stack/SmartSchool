const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createSchool,
  listSchools,
  getSchoolByCode,
} = require('../controllers/schoolController');

const router = express.Router();
router.use(protect);

router.post('/', requireRole(ROLES.SUPER_ADMIN), createSchool);
router.get('/', requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN), listSchools);
router.get('/:schoolId', requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN), getSchoolByCode);

module.exports = router;
