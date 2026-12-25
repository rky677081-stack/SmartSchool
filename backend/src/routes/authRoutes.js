const express = require('express');
const {
  login,
  logout,
  getMe,
  changePassword,
  forgotPassword,
  resetPassword,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const {
  requireSuperAdmin,
  requireSchoolAdmin,
  requireTeacher,
  requireStudent,
  requireParent,
  requireSameSchool,
  preventPrivilegeEscalation,
} = require('../middleware/roleMiddleware');
const {
  loginRateLimiter,
  passwordResetRateLimiter,
  registrationRateLimiter,
  registrationStatusRateLimiter,
} = require('../middleware/rateLimitMiddleware');
const {
  registerStudent,
  registerParent,
  registerTeacher,
  getRegistrationStatus,
} = require('../controllers/registrationController');

const router = express.Router();

// Public authentication & controlled registration routes (STUDENT, PARENT, TEACHER ONLY — never admins!)
router.post('/login', loginRateLimiter, login);
router.post('/logout', logout);
router.post('/forgot-password', passwordResetRateLimiter, forgotPassword);
router.post('/reset-password', passwordResetRateLimiter, resetPassword);
router.post('/register/student', registrationRateLimiter, registerStudent);
router.post('/register/parent', registrationRateLimiter, registerParent);
router.post('/register/teacher', registrationRateLimiter, registerTeacher);
router.get('/registration-status', registrationStatusRateLimiter, getRegistrationStatus);

// Protected authenticated routes
router.get('/me', protect, getMe);
router.post('/change-password', protect, preventPrivilegeEscalation, changePassword);

// Read-only RBAC verification routes (for testing role authorization & school isolation)
router.get('/access/super-admin', protect, requireSuperAdmin(), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Super Admin access verified.',
    role: req.user.role,
  });
});

router.get('/access/school-admin', protect, requireSchoolAdmin(), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'School Admin access verified.',
    role: req.user.role,
    schoolId: req.user.schoolId ? req.user.schoolId.toString() : null,
  });
});

router.get('/access/teacher', protect, requireTeacher(), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Teacher access verified.',
    role: req.user.role,
    schoolId: req.user.schoolId ? req.user.schoolId.toString() : null,
  });
});

router.get('/access/student', protect, requireStudent(), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Student access verified.',
    role: req.user.role,
    schoolId: req.user.schoolId ? req.user.schoolId.toString() : null,
  });
});

router.get('/access/parent', protect, requireParent(), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Parent access verified.',
    role: req.user.role,
    schoolId: req.user.schoolId ? req.user.schoolId.toString() : null,
  });
});

router.get(
  '/schools/:schoolId/access-check',
  protect,
  requireSameSchool('schoolId'),
  (req, res) => {
    res.status(200).json({
      success: true,
      message: 'School-level access verified.',
      role: req.user.role,
      schoolScope: req.schoolScope,
      requestedSchoolId: req.params.schoolId,
    });
  }
);

module.exports = router;
