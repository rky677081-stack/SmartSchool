const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createParentStudentLink,
  listParentStudentLinks,
  updateParentStudentLink,
  updateParentStudentStatus,
} = require('../controllers/parentStudentController');

const router = express.Router();
router.use(protect, requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN));

router.post('/', createParentStudentLink);
router.get('/', listParentStudentLinks);
router.put('/:id', updateParentStudentLink);
router.patch('/:id/status', updateParentStudentStatus);

module.exports = router;
