const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  generateInvoice,
  generateInvoicesBulk,
  getInvoices,
  getInvoiceById,
  getInvoicesByStudent,
  cancelInvoice,
  applyLateFee,
  waiveLateFee,
} = require('../controllers/feeInvoiceController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.STUDENT, ROLES.PARENT);

router.post('/generate', adminRoles, generateInvoice);
router.post('/generate-bulk', adminRoles, generateInvoicesBulk);
router.get('/student/:studentId', viewRoles, getInvoicesByStudent);
router.get('/', viewRoles, getInvoices);
router.get('/:id', viewRoles, getInvoiceById);
router.patch('/:id/cancel', adminRoles, cancelInvoice);
router.patch('/:id/apply-late-fee', adminRoles, applyLateFee);
router.patch('/:id/waive-late-fee', adminRoles, waiveLateFee);

module.exports = router;
