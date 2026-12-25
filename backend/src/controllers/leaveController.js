const fs = require('fs');
const mongoose = require('mongoose');
const LeaveRequest = require('../models/LeaveRequest');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const { ROLES } = require('../constants/roles');
const {
  isValidObjectId,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');
const { normalizeDateUTC } = require('../utils/attendanceUtils');
const {
  sanitizeOriginalName,
  resolveSafeLeaveFilePath,
  safeDeleteLeaveFile,
} = require('../middleware/leaveUploadMiddleware');

function cleanupUploaded(req) {
  if (req.file) safeDeleteLeaveFile(req.file.filename);
}

/**
 * POST /api/leaves
 */
async function createLeaveRequest(req, res, next) {
  try {
    const applicantType = req.body && req.body.applicantType ? String(req.body.applicantType).trim().toLowerCase() : '';
    const leaveType = req.body && req.body.leaveType ? String(req.body.leaveType).trim().toLowerCase() : '';
    const startDate = normalizeDateUTC(req.body && req.body.startDate);
    const endDate = normalizeDateUTC(req.body && req.body.endDate);
    const reason = req.body && req.body.reason ? String(req.body.reason).trim() : '';

    if (!LeaveRequest.CONSTANTS.APPLICANT_TYPES.includes(applicantType)) {
      cleanupUploaded(req);
      return res.status(400).json({ success: false, message: 'applicantType must be student or teacher.' });
    }
    if (!startDate || !endDate || endDate < startDate) {
      cleanupUploaded(req);
      return res.status(400).json({ success: false, message: 'Valid startDate and endDate (end >= start) are required.' });
    }

    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) {
      cleanupUploaded(req);
      return res.status(status).json({ success: false, message: error });
    }

    let applicantDoc = null;
    if (applicantType === 'student') {
      const requestedId = req.body.applicantId ? String(req.body.applicantId).trim() : '';

      if (req.user.role === ROLES.STUDENT) {
        applicantDoc = await Student.findOne({ userId: req.user._id, schoolId, isDeleted: false });
      } else if (req.user.role === ROLES.PARENT) {
        if (!isValidObjectId(requestedId)) {
          cleanupUploaded(req);
          return res.status(400).json({ success: false, message: 'Select a linked child (applicantId).' });
        }
        applicantDoc = await Student.findOne({
          _id: requestedId,
          linkedParentIds: req.user._id,
          schoolId,
          isDeleted: false,
        });
      } else if (req.user.role === ROLES.SUPER_ADMIN || req.user.role === ROLES.SCHOOL_ADMIN) {
        if (!isValidObjectId(requestedId)) {
          cleanupUploaded(req);
          return res.status(400).json({ success: false, message: 'Valid student applicantId is required.' });
        }
        applicantDoc = await Student.findOne({ _id: requestedId, schoolId, isDeleted: false });
      } else {
        cleanupUploaded(req);
        return res.status(403).json({ success: false, message: 'Not authorized to apply for student leave.' });
      }
    } else {
      const requestedId = req.body.applicantId ? String(req.body.applicantId).trim() : '';

      if (req.user.role === ROLES.TEACHER) {
        applicantDoc = await Teacher.findOne({ userId: req.user._id, schoolId, isArchived: false });
      } else if (req.user.role === ROLES.SUPER_ADMIN || req.user.role === ROLES.SCHOOL_ADMIN) {
        if (!isValidObjectId(requestedId)) {
          cleanupUploaded(req);
          return res.status(400).json({ success: false, message: 'Valid teacher applicantId is required.' });
        }
        applicantDoc = await Teacher.findOne({ _id: requestedId, schoolId, isArchived: false });
      } else {
        cleanupUploaded(req);
        return res.status(403).json({ success: false, message: 'Not authorized to apply for teacher leave.' });
      }
    }

    if (!applicantDoc) {
      cleanupUploaded(req);
      return res.status(404).json({ success: false, message: 'Applicant record not found or unauthorized.' });
    }

    const supportingDocument = req.file
      ? {
          originalName: sanitizeOriginalName(req.file.originalname),
          storedName: req.file.filename,
          mimeType: req.file.mimetype,
          size: req.file.size,
          uploadedAt: new Date(),
        }
      : undefined;

    const leave = await LeaveRequest.create({
      applicantId: applicantDoc._id,
      applicantModel: applicantType === 'student' ? 'Student' : 'Teacher',
      applicantType,
      schoolId,
      leaveType,
      startDate,
      endDate,
      reason,
      supportingDocument,
      status: 'pending',
      createdBy: req.user._id,
    });

    return res.status(201).json({
      success: true,
      message: 'Leave request submitted successfully.',
      leave,
    });
  } catch (err) {
    cleanupUploaded(req);
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return next(err);
  }
}

/**
 * GET /api/leaves
 */
async function getLeaveRequests(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.user.role === ROLES.STUDENT) {
      const own = await Student.findOne({ userId: req.user._id, schoolId: filter.schoolId }).select('_id');
      filter.applicantType = 'student';
      filter.applicantId = own ? own._id : null;
    } else if (req.user.role === ROLES.PARENT) {
      const kids = await Student.find({ linkedParentIds: req.user._id, schoolId: filter.schoolId }).select('_id');
      filter.applicantType = 'student';
      filter.applicantId = { $in: kids.map((k) => k._id) };
    } else if (req.user.role === ROLES.TEACHER) {
      const self = await Teacher.findOne({ userId: req.user._id, schoolId: filter.schoolId }).select('_id');
      filter.applicantType = 'teacher';
      filter.applicantId = self ? self._id : null;
    }

    if (req.query.applicantType && LeaveRequest.CONSTANTS.APPLICANT_TYPES.includes(req.query.applicantType)) {
      if (req.user.role === ROLES.SUPER_ADMIN || req.user.role === ROLES.SCHOOL_ADMIN) {
        filter.applicantType = req.query.applicantType;
      }
    }
    if (req.query.status && LeaveRequest.CONSTANTS.LEAVE_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.leaveType && LeaveRequest.CONSTANTS.LEAVE_TYPES.includes(req.query.leaveType)) {
      filter.leaveType = req.query.leaveType;
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, leaves] = await Promise.all([
      LeaveRequest.countDocuments(filter),
      LeaveRequest.find(filter)
        .populate('applicantId', 'firstName lastName admissionNumber employeeId')
        .populate('reviewedBy', 'fullName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      leaves,
      pagination: paginationMeta(total, page, limit, leaves.length),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/leaves/:id
 */
async function getLeaveById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid leave request ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const leave = await LeaveRequest.findOne(filter)
      .populate('applicantId', 'firstName lastName admissionNumber employeeId userId linkedParentIds')
      .populate('reviewedBy', 'fullName')
      .populate('reviewHistory.reviewedBy', 'fullName');

    if (!leave) return res.status(404).json({ success: false, message: 'Leave request not found.' });

    const isOwner =
      leave.createdBy.toString() === req.user._id.toString() ||
      (leave.applicantId && leave.applicantId.userId && leave.applicantId.userId.toString() === req.user._id.toString()) ||
      (leave.applicantId && Array.isArray(leave.applicantId.linkedParentIds) && leave.applicantId.linkedParentIds.some((p) => p.toString() === req.user._id.toString()));

    if (req.user.role !== ROLES.SUPER_ADMIN && req.user.role !== ROLES.SCHOOL_ADMIN && !isOwner) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    return res.status(200).json({ success: true, leave });
  } catch (err) {
    return next(err);
  }
}

async function reviewLeave(req, res, next, targetStatus) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid leave request ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const leave = await LeaveRequest.findOne(filter);
    if (!leave) return res.status(404).json({ success: false, message: 'Leave request not found.' });

    if (leave.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: `This leave request has already been ${leave.status}.`,
      });
    }

    const remarks = req.body && req.body.reviewRemarks ? String(req.body.reviewRemarks).trim() : '';

    leave.status = targetStatus;
    leave.reviewedBy = req.user._id;
    leave.reviewedAt = new Date();
    leave.reviewRemarks = remarks;
    leave.reviewHistory.push({
      status: targetStatus,
      reviewedBy: req.user._id,
      remarks,
      reviewedAt: leave.reviewedAt,
    });
    await leave.save();

    return res.status(200).json({
      success: true,
      message: `Leave request ${targetStatus}.`,
      leave,
    });
  } catch (err) {
    return next(err);
  }
}

const approveLeave = (req, res, next) => reviewLeave(req, res, next, 'approved');
const rejectLeave = (req, res, next) => reviewLeave(req, res, next, 'rejected');

async function downloadLeaveDocument(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid leave request ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const leave = await LeaveRequest.findOne(filter);
    if (!leave || !leave.supportingDocument || !leave.supportingDocument.storedName) {
      return res.status(404).json({ success: false, message: 'Supporting document not found.' });
    }

    const filePath = resolveSafeLeaveFilePath(leave.supportingDocument.storedName);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Stored file unavailable.' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', leave.supportingDocument.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeOriginalName(leave.supportingDocument.originalName)}"`);
    return fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createLeaveRequest,
  getLeaveRequests,
  getLeaveById,
  approveLeave,
  rejectLeave,
  downloadLeaveDocument,
};
