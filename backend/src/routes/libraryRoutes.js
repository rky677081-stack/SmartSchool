const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  listCategories,
  createCategory,
  createBook,
  listBooks,
  getBookById,
  updateBook,
  deleteBook,
  issueBook,
  listIssues,
  getIssueById,
  returnBook,
  renewBook,
  payFine,
  waiveFine,
  getOverdueBooks,
  getBorrowerHistory,
  getLibraryStats,
} = require('../controllers/libraryController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);

// Summary & reports
router.get('/stats', adminRoles, getLibraryStats);
router.get('/overdue', adminRoles, getOverdueBooks);
router.get('/borrower/:borrowerId', getBorrowerHistory);

// Categories
router.get('/categories', listCategories);
router.post('/categories', adminRoles, createCategory);

// Books
router.post('/books', adminRoles, createBook);
router.get('/books', listBooks);
router.get('/books/:id', getBookById);
router.put('/books/:id', adminRoles, updateBook);
router.delete('/books/:id', adminRoles, deleteBook);

// Issues / Returns / Renewals / Fines
router.post('/issues', adminRoles, issueBook);
router.get('/issues', listIssues);
router.get('/issues/:id', getIssueById);
router.patch('/issues/:id/return', adminRoles, returnBook);
router.patch('/issues/:id/renew', adminRoles, renewBook);
router.patch('/issues/:id/pay-fine', adminRoles, payFine);
router.patch('/issues/:id/waive-fine', adminRoles, waiveFine);

module.exports = router;
