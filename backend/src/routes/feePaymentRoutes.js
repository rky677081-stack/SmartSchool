const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  recordPayment,
  getPayments,
  getPaymentById,
  verifyPayment,
  reversePayment,
  getReceipt,
  downloadReceiptPdf,
} = require('../controllers/feePaymentController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.STUDENT, ROLES.PARENT);

router.post('/', adminRoles, recordPayment);
router.get('/', viewRoles, getPayments);
router.get('/:id/receipt/pdf', viewRoles, downloadReceiptPdf);
router.get('/:id/receipt', viewRoles, getReceipt);
router.get('/:id', viewRoles, getPaymentById);
router.patch('/:id/verify', adminRoles, verifyPayment);
router.patch('/:id/reverse', adminRoles, reversePayment);

module.exports = router;
