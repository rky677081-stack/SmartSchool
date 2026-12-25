const User = require('../models/User');
const {
  AUTH_COOKIE_NAME,
  verifyAuthToken,
  clearAuthCookie,
} = require('../utils/token');

/**
 * Verifies the HTTP-only JWT cookie and attaches the authenticated user to req.user.
 * Rejects missing, expired, malformed, inactive, or post-password-change tokens.
 */
async function protect(req, res, next) {
  try {
    const token = req.cookies ? req.cookies[AUTH_COOKIE_NAME] : null;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in.',
      });
    }

    let decoded;
    try {
      decoded = verifyAuthToken(token);
    } catch (err) {
      clearAuthCookie(res);

      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          message: 'Your session has expired. Please sign in again.',
        });
      }

      return res.status(401).json({
        success: false,
        message: 'Invalid authentication token. Please sign in again.',
      });
    }

    if (!decoded || !decoded.sub) {
      clearAuthCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Invalid authentication token. Please sign in again.',
      });
    }

    const user = await User.findById(decoded.sub);
    if (!user) {
      clearAuthCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Account not found. Please sign in again.',
      });
    }

    const acctStatus = user.accountStatus || (user.isActive ? 'ACTIVE' : 'SUSPENDED');
    if (!user.isActive || !['APPROVED', 'ACTIVE'].includes(acctStatus)) {
      clearAuthCookie(res);
      return res.status(403).json({
        success: false,
        code: `ACCOUNT_${acctStatus}`,
        message: 'Your account is not active. Please contact your school administrator.',
      });
    }

    if (user.changedPasswordAfter(decoded.iat)) {
      clearAuthCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Password was recently changed. Please sign in again.',
      });
    }

    req.user = user;
    req.auth = {
      userId: user._id.toString(),
      role: user.role,
      schoolId: user.schoolId ? user.schoolId.toString() : null,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { protect };
