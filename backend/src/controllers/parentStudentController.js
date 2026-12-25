const ParentStudent = require('../models/ParentStudent');
const Student = require('../models/Student');
const User = require('../models/User');
const { ROLES } = require('../constants/roles');
const {
  isValidObjectId,
  getPagination,
  paginationMeta,
  handleMongooseError,
} = require('../utils/schoolScope');
const { resolvePart10SchoolId } = require('../utils/part10Scope');

async function syncStudentLinkedParentIds(studentId, schoolId) {
  const activeParentIds = await ParentStudent.find({
    schoolId,
    studentId,
    status: 'active',
  }).distinct('parentUserId');

  await Student.updateOne(
    { _id: studentId, schoolId },
    { $set: { linkedParentIds: activeParentIds } }
  );
}

async function createParentStudentLink(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const { parentUserId, studentId, relationship, isPrimaryGuardian } = req.body || {};
    if (!isValidObjectId(String(parentUserId || '')) || !isValidObjectId(String(studentId || ''))) {
      return res.status(400).json({ success: false, message: 'Valid parentUserId and studentId are required.' });
    }

    // Verify parent exists with role PARENT in the EXACT same school (never auto-link by email/name)
    const [parentUser, student] = await Promise.all([
      User.findOne({ _id: parentUserId, schoolId: scope.schoolId, role: ROLES.PARENT, isActive: true }),
      Student.findOne({ _id: studentId, schoolId: scope.schoolId, isDeleted: false }),
    ]);

    if (!parentUser) {
      return res.status(404).json({
        success: false,
        message: 'Active Parent user account not found in this school.',
      });
    }
    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Active Student record not found in this school.',
      });
    }

    const link = await ParentStudent.create({
      parentUserId: parentUser._id,
      studentId: student._id,
      relationship: ParentStudent.RELATIONSHIPS.includes(relationship) ? relationship : 'Guardian',
      isPrimaryGuardian: Boolean(isPrimaryGuardian),
      schoolId: scope.schoolId,
      status: 'active',
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await syncStudentLinkedParentIds(student._id, scope.schoolId);

    const populated = await ParentStudent.findById(link._id)
      .populate('parentUserId', 'fullName email role')
      .populate('studentId', 'firstName lastName admissionNumber classId sectionId');

    return res.status(201).json({
      success: true,
      message: 'Parent-student relationship linked successfully.',
      data: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'This parent is already linked to the selected student.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to create parent-student relationship.' });
  }
}

async function listParentStudentLinks(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = { schoolId: scope.schoolId };
    if (req.query.parentUserId && isValidObjectId(req.query.parentUserId)) {
      filter.parentUserId = req.query.parentUserId;
    }
    if (req.query.studentId && isValidObjectId(req.query.studentId)) {
      filter.studentId = req.query.studentId;
    }
    if (req.query.status && ParentStudent.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const { page, limit, skip } = getPagination(req.query);
    const [links, total] = await Promise.all([
      ParentStudent.find(filter)
        .populate('parentUserId', 'fullName email role isActive')
        .populate('studentId', 'firstName lastName admissionNumber classId sectionId status')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ParentStudent.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: links,
      pagination: paginationMeta(total, page, limit, links.length),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to list parent-student relationships.' });
  }
}

async function updateParentStudentLink(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid relationship ID.' });
    }

    const link = await ParentStudent.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!link) return res.status(404).json({ success: false, message: 'Relationship not found.' });

    const { relationship, isPrimaryGuardian } = req.body || {};
    if (relationship !== undefined && ParentStudent.RELATIONSHIPS.includes(relationship)) {
      link.relationship = relationship;
    }
    if (isPrimaryGuardian !== undefined) {
      link.isPrimaryGuardian = Boolean(isPrimaryGuardian);
    }
    link.updatedBy = req.user._id;
    await link.save();

    return res.status(200).json({
      success: true,
      message: 'Relationship updated successfully.',
      data: link,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to update relationship.' });
  }
}

async function updateParentStudentStatus(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid relationship ID.' });
    }

    const { status } = req.body || {};
    if (!ParentStudent.STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be "active" or "inactive".' });
    }

    const link = await ParentStudent.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!link) return res.status(404).json({ success: false, message: 'Relationship not found.' });

    link.status = status;
    link.updatedBy = req.user._id;
    await link.save();

    await syncStudentLinkedParentIds(link.studentId, scope.schoolId);

    return res.status(200).json({
      success: true,
      message: `Relationship marked ${status}.`,
      data: link,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to update relationship status.' });
  }
}

module.exports = {
  createParentStudentLink,
  listParentStudentLinks,
  updateParentStudentLink,
  updateParentStudentStatus,
};
