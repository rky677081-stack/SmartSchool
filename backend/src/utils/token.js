const jwt = require('jsonwebtoken');

const AUTH_COOKIE_NAME = 'smartschool_token';
const JWT_ISSUER = 'smartschool-api';
const JWT_AUDIENCE = 'smartschool-client';

/**
 * Parses durations like "1d", "12h", "30m", "3600s" into milliseconds.
 */
function parseDurationToMs(duration) {
  if (!duration) {
    return 24 * 60 * 60 * 1000;
  }

  const trimmed = String(duration).trim();
  const match = trimmed.match(/^(\d+)\s*([smhd])$/i);

  if (!match) {
    const asNumber = Number(trimmed);
    return Number.isFinite(asNumber) && asNumber > 0 ? asNumber * 1000 : 24 * 60 * 60 * 1000;
  }

  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return value * multipliers[unit];
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 32) {
    throw new Error('JWT_SECRET must be set in backend/.env and be at least 32 characters long.');
  }
  return secret;
}

function signAuthToken(user) {
  const expiresIn = process.env.JWT_EXPIRES_IN || '1d';

  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      schoolId: user.schoolId ? user.schoolId.toString() : null,
    },
    getJwtSecret(),
    {
      expiresIn,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }
  );
}

function verifyAuthToken(token) {
  return jwt.verify(token, getJwtSecret(), {
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

function getCookieBaseOptions() {
  const isSecure = process.env.COOKIE_SECURE === 'true';
  const isProduction = process.env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    secure: isSecure,
    sameSite: isProduction && isSecure ? 'none' : 'lax',
    path: '/',
  };
}

function setAuthCookie(res, token) {
  const expiresIn = process.env.JWT_EXPIRES_IN || '1d';
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...getCookieBaseOptions(),
    maxAge: parseDurationToMs(expiresIn),
  });
}

function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE_NAME, getCookieBaseOptions());
}

module.exports = {
  AUTH_COOKIE_NAME,
  getJwtSecret,
  signAuthToken,
  verifyAuthToken,
  setAuthCookie,
  clearAuthCookie,
};
