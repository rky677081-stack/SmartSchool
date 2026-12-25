const School = require('../models/School');
const { ROLES } = require('../constants/roles');
const { normalizeSchoolId, isValidSchoolId, INVALID_SCHOOL_ID_MESSAGE } = require('../utils/validators');
const { handleMongooseError } = require('../utils/schoolScope');

/**
 * POST /api/schools
 * Super Admin creates a new school. schoolId is ALWAYS auto-generated on the server;
 * any client-supplied schoolId is ignored.
 */
async function createSchool(req, res, next) {
  try {
    const name = req.body && typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'School name is required (minimum 2 characters).',
      });
    }

    const schoolId = await School.generateUniqueSchoolId();

    const school = await School.create({
      schoolId,
      name,
      email: String((req.body && req.body.email) || '').trim().toLowerCase(),
      phone: String((req.body && req.body.phone) || '').trim(),
      address: String((req.body && req.body.address) || '').trim(),
      isActive: true,
      createdBy: req.user._id,
    });

    return res.status(201).json({
      success: true,
      message: `School created successfully. Generated School ID: ${school.schoolId}`,
      data: school.toJSON(),
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A school with that generated schoolId already exists. Please retry.');
    if (handled) return handled;
    return next(err);
  }
}

/**
 * GET /api/schools
 * SUPER_ADMIN sees all schools; non-SUPER_ADMIN sees only their own school.
 */
async function listSchools(req, res, next) {
  try {
    const filter = {};
    if (req.user.role !== ROLES.SUPER_ADMIN) {
      if (!req.user.schoolId) {
        return res.status(200).json({ success: true, data: [] });
      }
      filter.schoolId = normalizeSchoolId(req.user.schoolId);
    }

    const schools = await School.find(filter).sort({ name: 1 });
    return res.status(200).json({
      success: true,
      data: schools.map((s) => s.toJSON()),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/schools/:schoolId
 */
async function getSchoolByCode(req, res, next) {
  try {
    const requested = normalizeSchoolId(req.params.schoolId);
    if (!isValidSchoolId(requested)) {
      return res.status(400).json({ success: false, message: INVALID_SCHOOL_ID_MESSAGE });
    }

    if (req.user.role !== ROLES.SUPER_ADMIN) {
      const own = normalizeSchoolId(req.user.schoolId);
      if (!own || own !== requested) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. You cannot access another school.',
        });
      }
    }

    const school = await School.findOne({ schoolId: requested });
    if (!school) {
      return res.status(404).json({ success: false, message: 'School not found.' });
    }

    return res.status(200).json({ success: true, data: school.toJSON() });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createSchool,
  listSchools,
  getSchoolByCode,
};
