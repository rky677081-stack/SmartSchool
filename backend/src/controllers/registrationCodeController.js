const RegistrationCode = require('../models/RegistrationCode');
const Student = require('../models/Student');
const { ROLES } = require('../constants/roles');
const { isValidObjectId, handleMongooseError } = require('../utils/schoolScope');
const { resolvePart10SchoolId } = require('../utils/part10Scope');

async function generateRegistrationCode(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const { registrationType, label, expiresInDays, expiresAt, maxUses, allowedStudentId } = req.body || {};
    if (!RegistrationCode.TYPES.includes(registrationType)) {
      return res.status(400).json({
        success: false,
        message: 'registrationType must be STUDENT, PARENT, or TEACHER.',
      });
    }

    let expiry = expiresAt ? new Date(expiresAt) : new Date(Date.now() + Math.min(365, Math.max(1, Number(expiresInDays) || 7)) * 24 * 60 * 60 * 1000);
    if (Number.isNaN(expiry.getTime()) || expiry <= new Date()) {
      return res.status(400).json({ success: false, message: 'expiresAt must be a valid future date.' });
    }

    let validStudentId = null;
    if (allowedStudentId) {
      if (registrationType !== 'PARENT') {
        return res.status(400).json({ success: false, message: 'allowedStudentId is supported only for PARENT codes.' });
      }
      if (!isValidObjectId(String(allowedStudentId))) {
        return res.status(400).json({ success: false, message: 'Invalid allowedStudentId.' });
      }
      const stu = await Student.findOne({ _id: allowedStudentId, schoolId: scope.schoolId, isDeleted: false }).select('_id');
      if (!stu) return res.status(404).json({ success: false, message: 'Student not found in this school.' });
      validStudentId = stu._id;
    }

    const uses = Math.min(500, Math.max(1, parseInt(maxUses, 10) || 1));
    const rawCode = RegistrationCode.generateRawCode(registrationType);
    const codeHash = RegistrationCode.hashCode(rawCode);

    const doc = await RegistrationCode.create({
      codeHash,
      codePrefix: `${rawCode.slice(0, 10)}••••`,
      label: String(label || '').trim().slice(0, 120),
      registrationType,
      schoolId: scope.schoolId,
      allowedStudentId: validStudentId,
      expiresAt: expiry,
      maxUses: uses,
      usedCount: 0,
      isActive: true,
      createdBy: req.user._id,
    });

    // Return plaintext code ONCE at generation time — never stored or returned again
    return res.status(201).json({
      success: true,
      message: 'Registration code generated. Copy and share it securely — it will not be shown again.',
      data: {
        ...doc.toJSON(),
        code: rawCode,
      },
    });
  } catch (err) {
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to generate registration code.' });
  }
}

async function listRegistrationCodes(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = { schoolId: scope.schoolId };
    if (req.query.registrationType && RegistrationCode.TYPES.includes(req.query.registrationType)) {
      filter.registrationType = req.query.registrationType;
    }
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;

    const codes = await RegistrationCode.find(filter)
      .populate('createdBy', 'fullName')
      .populate('allowedStudentId', 'firstName lastName admissionNumber')
      .populate('usageHistory.userId', 'fullName email')
      .sort({ createdAt: -1 })
      .limit(100);

    return res.status(200).json({ success: true, data: codes });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to list registration codes.' });
  }
}

async function toggleRegistrationCodeStatus(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid code ID.' });
    }

    const isActive = Boolean(req.body && req.body.isActive);
    const updated = await RegistrationCode.findOneAndUpdate(
      { _id: req.params.id, schoolId: scope.schoolId },
      { $set: { isActive } },
      { new: true }
    );
    if (!updated) return res.status(404).json({ success: false, message: 'Registration code not found.' });

    return res.status(200).json({
      success: true,
      message: `Registration code ${isActive ? 'activated' : 'deactivated'}.`,
      data: updated,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to update registration code status.' });
  }
}

module.exports = {
  generateRegistrationCode,
  listRegistrationCodes,
  toggleRegistrationCodeStatus,
};
