const RegistrationRequest = require('../models/RegistrationRequest');
const User = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const ParentStudent = require('../models/ParentStudent');
const { ROLES } = require('../constants/roles');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
} = require('../utils/schoolScope');
const { resolvePart10SchoolId } = require('../utils/part10Scope');

async function listRegistrationRequests(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = { schoolId: scope.schoolId };
    if (req.query.status && RegistrationRequest.STATUSES.includes(req.query.status.toUpperCase())) {
      filter.status = req.query.status.toUpperCase();
    }
    if (req.query.registrationType && RegistrationRequest.TYPES.includes(req.query.registrationType.toUpperCase())) {
      filter.registrationType = req.query.registrationType.toUpperCase();
    }
    if (req.query.startDate || req.query.endDate) {
      filter.createdAt = {};
      if (req.query.startDate) filter.createdAt.$gte = new Date(req.query.startDate);
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        end.setUTCHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
    }

    if (req.query.search) {
      const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
      const matchedUsers = await User.find({
        schoolId: scope.schoolId,
        $or: [{ fullName: rx }, { email: rx }],
      }).distinct('_id');
      filter.$or = [
        { userId: { $in: matchedUsers } },
        { 'metadata.admissionNumber': rx },
        { 'metadata.employeeId': rx },
      ];
    }

    const { page, limit, skip } = getPagination(req.query);
    const [items, total] = await Promise.all([
      RegistrationRequest.find(filter)
        .populate('userId', 'fullName email mobileNumber role accountStatus isActive createdAt')
        .populate('linkedRecordId', 'firstName lastName admissionNumber employeeId classId sectionId department designation')
        .populate('reviewedBy', 'fullName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      RegistrationRequest.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: items,
      pagination: paginationMeta(total, page, limit, items.length),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load registration requests.' });
  }
}

async function getRegistrationRequestById(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid request ID.' });
    }

    const doc = await RegistrationRequest.findOne({ _id: req.params.id, schoolId: scope.schoolId })
      .populate('userId', 'fullName email mobileNumber role accountStatus isActive createdAt')
      .populate('linkedRecordId')
      .populate('reviewedBy', 'fullName email');

    if (!doc) return res.status(404).json({ success: false, message: 'Registration request not found.' });
    return res.status(200).json({ success: true, data: doc });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load registration request.' });
  }
}

async function approveRegistrationRequest(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid request ID.' });
    }

    const doc = await RegistrationRequest.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!doc) return res.status(404).json({ success: false, message: 'Registration request not found.' });
    if (doc.status !== 'PENDING') {
      return res.status(409).json({ success: false, message: `Request is already ${doc.status}.` });
    }

    const user = await User.findOne({ _id: doc.userId, schoolId: scope.schoolId });
    if (!user) return res.status(404).json({ success: false, message: 'Associated user account not found.' });

    // Link existing verified record safely inside same school
    if (doc.registrationType === 'STUDENT' && doc.linkedRecordId) {
      const student = await Student.findOne({ _id: doc.linkedRecordId, schoolId: scope.schoolId, isDeleted: false });
      if (!student) return res.status(404).json({ success: false, message: 'Target student record not found.' });
      if (student.userId && String(student.userId) !== String(user._id)) {
        return res.status(409).json({ success: false, message: 'Student record is already linked to another user account.' });
      }
      student.userId = user._id;
      await student.save({ validateBeforeSave: false });
    } else if (doc.registrationType === 'TEACHER' && doc.linkedRecordId) {
      const teacher = await Teacher.findOne({ _id: doc.linkedRecordId, schoolId: scope.schoolId });
      if (!teacher) return res.status(404).json({ success: false, message: 'Target teacher record not found.' });
      if (teacher.userId && String(teacher.userId) !== String(user._id)) {
        return res.status(409).json({ success: false, message: 'Teacher record is already linked to another user account.' });
      }
      teacher.userId = user._id;
      await teacher.save({ validateBeforeSave: false });
    } else if (doc.registrationType === 'PARENT' && doc.linkedRecordId) {
      const student = await Student.findOne({ _id: doc.linkedRecordId, schoolId: scope.schoolId, isDeleted: false });
      if (!student) return res.status(404).json({ success: false, message: 'Target child record not found.' });
      const rel = ParentStudent.RELATIONSHIPS.includes(doc.metadata && doc.metadata.relationship)
        ? doc.metadata.relationship
        : 'Guardian';
      await ParentStudent.findOneAndUpdate(
        { schoolId: scope.schoolId, parentUserId: user._id, studentId: student._id },
        {
          $set: { status: 'active', relationship: rel, updatedBy: req.user._id },
          $setOnInsert: { createdBy: req.user._id, isPrimaryGuardian: false },
        },
        { upsert: true, new: true }
      );
      const activeParentIds = await ParentStudent.find({
        schoolId: scope.schoolId,
        studentId: student._id,
        status: 'active',
      }).distinct('parentUserId');
      await Student.updateOne({ _id: student._id }, { $set: { linkedParentIds: activeParentIds } });
    }

    const now = new Date();
    user.accountStatus = 'APPROVED';
    user.isActive = true;
    await user.save({ validateBeforeSave: false });

    doc.status = 'APPROVED';
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = now;
    doc.history.push({ status: 'APPROVED', reason: 'Approved by school administrator.', actorId: req.user._id, at: now });
    await doc.save();

    return res.status(200).json({
      success: true,
      message: `${doc.registrationType} registration approved and account activated.`,
      data: doc,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to approve registration request.' });
  }
}

async function rejectRegistrationRequest(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid request ID.' });
    }

    const reason = String((req.body && req.body.rejectionReason) || '').trim();
    if (!reason || reason.length < 3) {
      return res.status(400).json({ success: false, message: 'A rejection reason is required.' });
    }

    const doc = await RegistrationRequest.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!doc) return res.status(404).json({ success: false, message: 'Registration request not found.' });
    if (doc.status !== 'PENDING') {
      return res.status(409).json({ success: false, message: `Request is already ${doc.status}.` });
    }

    const now = new Date();
    await User.updateOne(
      { _id: doc.userId, schoolId: scope.schoolId },
      { $set: { accountStatus: 'REJECTED', isActive: false } }
    );

    doc.status = 'REJECTED';
    doc.rejectionReason = reason.slice(0, 500);
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = now;
    doc.history.push({ status: 'REJECTED', reason: reason.slice(0, 500), actorId: req.user._id, at: now });
    await doc.save();

    return res.status(200).json({
      success: true,
      message: 'Registration request rejected.',
      data: doc,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to reject registration request.' });
  }
}

module.exports = {
  listRegistrationRequests,
  getRegistrationRequestById,
  approveRegistrationRequest,
  rejectRegistrationRequest,
};
