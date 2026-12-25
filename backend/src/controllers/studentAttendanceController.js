const mongoose = require('mongoose');
const StudentAttendance = require('../models/StudentAttendance');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const TeacherAssignment = require('../models/TeacherAssignment');
const AcademicSession = require('../models/AcademicSession');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const { ROLES } = require('../constants/roles');
const {
  isValidObjectId,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');
const {
  normalizeDateUTC,
  getDateRangeForPeriod,
  calculateAttendanceStats,
} = require('../utils/attendanceUtils');

/**
 * Verifies a TEACHER is assigned to the requested class/section in this school/session.
 */
async function verifyTeacherClassAccess(user, { schoolId, classId, sectionId, academicSessionId }) {
  if (user.role === ROLES.SUPER_ADMIN || user.role === ROLES.SCHOOL_ADMIN) {
    return true;
  }
  if (user.role !== ROLES.TEACHER) {
    return false;
  }
  const teacher = await Teacher.findOne({ userId: user._id, schoolId, isArchived: false }).select('_id');
  if (!teacher) return false;

  const assignment = await TeacherAssignment.findOne({
    teacherId: teacher._id,
    schoolId,
    academicSessionId,
    classId,
    status: 'active',
    $or: [{ sectionId }, { sectionId: null }],
  }).select('_id');

  return Boolean(assignment);
}

/**
 * POST /api/student-attendance/bulk
 */
async function bulkMarkStudentAttendance(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { academicSessionId, classId, sectionId, date, records } = req.body || {};

    if (!isValidObjectId(academicSessionId) || !isValidObjectId(classId) || !isValidObjectId(sectionId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid academicSessionId, classId, and sectionId are required.',
      });
    }

    const normalizedDate = normalizeDateUTC(date);
    if (!normalizedDate) {
      return res.status(400).json({ success: false, message: 'A valid attendance date (YYYY-MM-DD) is required.' });
    }

    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one student attendance record is required.' });
    }

    const [session, classItem, section] = await Promise.all([
      AcademicSession.findOne({ _id: academicSessionId, schoolId }),
      ClassModel.findOne({ _id: classId, schoolId, academicSessionId }),
      Section.findOne({ _id: sectionId, schoolId, classId }),
    ]);

    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in this school.' });
    if (!classItem) return res.status(404).json({ success: false, message: 'Class not found in this school/session.' });
    if (!section) return res.status(404).json({ success: false, message: 'Section not found in this class/school.' });

    const hasAccess = await verifyTeacherClassAccess(req.user, {
      schoolId,
      classId: classItem._id,
      sectionId: section._id,
      academicSessionId: session._id,
    });
    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Teachers can only mark attendance for their assigned classes.',
      });
    }

    // Validate studentIds & verify all belong to this school
    const studentIds = [...new Set(records.map((r) => (r && r.studentId ? String(r.studentId).trim() : '')))];
    if (studentIds.some((id) => !isValidObjectId(id))) {
      return res.status(400).json({ success: false, message: 'One or more studentIds are invalid.' });
    }

    const validStudents = await Student.find({
      _id: { $in: studentIds },
      schoolId,
      isDeleted: false,
    }).select('_id');
    if (validStudents.length !== studentIds.length) {
      return res.status(400).json({
        success: false,
        message: 'One or more students do not belong to this school or are inactive.',
      });
    }

    // Reject duplicate submission cleanly
    const existingCount = await StudentAttendance.countDocuments({
      schoolId,
      academicSessionId: session._id,
      studentId: { $in: studentIds },
      date: normalizedDate,
    });
    if (existingCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Attendance has already been marked for ${existingCount} student(s) on this date. Use Edit/Correction to update existing records.`,
      });
    }

    const docs = [];
    const seen = new Set();
    for (const r of records) {
      const sid = String(r.studentId).trim();
      if (seen.has(sid)) continue;
      seen.add(sid);

      const attStatus = String(r.status || '').trim().toLowerCase();
      if (!StudentAttendance.STATUSES.includes(attStatus)) {
        return res.status(400).json({
          success: false,
          message: `Invalid status "${r.status}". Must be present, absent, late, or leave.`,
        });
      }

      docs.push({
        studentId: new mongoose.Types.ObjectId(sid),
        schoolId,
        academicSessionId: session._id,
        classId: classItem._id,
        sectionId: section._id,
        date: normalizedDate,
        status: attStatus,
        arrivalTime: r.arrivalTime ? String(r.arrivalTime).trim() : '',
        remarks: r.remarks ? String(r.remarks).trim() : '',
        markedBy: req.user._id,
      });
    }

    const inserted = await StudentAttendance.insertMany(docs, { ordered: true });

    return res.status(201).json({
      success: true,
      message: `Attendance marked for ${inserted.length} student(s).`,
      count: inserted.length,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Duplicate attendance record detected for this date.');
    if (handled) return handled;
    return next(err);
  }
}

/**
 * GET /api/student-attendance
 */
async function getStudentAttendance(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.user.role === ROLES.STUDENT) {
      const ownStudent = await Student.findOne({ userId: req.user._id, schoolId: filter.schoolId, isDeleted: false }).select('_id');
      if (!ownStudent) return res.status(200).json({ success: true, records: [], pagination: paginationMeta(0, 1, 20, 0) });
      filter.studentId = ownStudent._id;
    } else if (req.user.role === ROLES.PARENT) {
      const kids = await Student.find({ linkedParentIds: req.user._id, schoolId: filter.schoolId, isDeleted: false }).select('_id');
      filter.studentId = { $in: kids.map((k) => k._id) };
    } else if (req.user.role === ROLES.TEACHER) {
      const teacher = await Teacher.findOne({ userId: req.user._id, schoolId: filter.schoolId, isArchived: false }).select('_id');
      if (!teacher) return res.status(200).json({ success: true, records: [], pagination: paginationMeta(0, 1, 20, 0) });
      const assignments = await TeacherAssignment.find({ teacherId: teacher._id, schoolId: filter.schoolId, status: 'active' }).select('classId sectionId');
      if (!assignments.length) return res.status(200).json({ success: true, records: [], pagination: paginationMeta(0, 1, 20, 0) });
      filter.$or = assignments.map((a) => (a.sectionId ? { classId: a.classId, sectionId: a.sectionId } : { classId: a.classId }));
    }

    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }
    if (req.query.classId && isValidObjectId(req.query.classId)) {
      filter.classId = new mongoose.Types.ObjectId(req.query.classId);
    }
    if (req.query.sectionId && isValidObjectId(req.query.sectionId)) {
      filter.sectionId = new mongoose.Types.ObjectId(req.query.sectionId);
    }
    if (req.query.studentId && isValidObjectId(req.query.studentId) && (req.user.role === ROLES.SUPER_ADMIN || req.user.role === ROLES.SCHOOL_ADMIN || req.user.role === ROLES.TEACHER)) {
      filter.studentId = new mongoose.Types.ObjectId(req.query.studentId);
    }
    if (req.query.status && StudentAttendance.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }

    if (req.query.date) {
      const dt = normalizeDateUTC(req.query.date);
      if (!dt) return res.status(400).json({ success: false, message: 'Invalid date format (use YYYY-MM-DD).' });
      filter.date = dt;
    } else if (req.query.startDate || req.query.endDate) {
      filter.date = {};
      if (req.query.startDate) {
        const s = normalizeDateUTC(req.query.startDate);
        if (s) filter.date.$gte = s;
      }
      if (req.query.endDate) {
        const e = normalizeDateUTC(req.query.endDate);
        if (e) filter.date.$lte = e;
      }
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, records] = await Promise.all([
      StudentAttendance.countDocuments(filter),
      StudentAttendance.find(filter)
        .populate('studentId', 'firstName lastName admissionNumber')
        .populate('classId', 'name')
        .populate('sectionId', 'name')
        .populate('markedBy', 'fullName')
        .populate('updatedBy', 'fullName')
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      records,
      pagination: paginationMeta(total, page, limit, records.length),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/student-attendance/report
 */
async function getStudentAttendanceReport(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    const period = ['daily', 'weekly', 'monthly'].includes(req.query.period) ? req.query.period : 'daily';
    let startDate;
    let endDate;

    if (req.query.startDate && req.query.endDate) {
      startDate = normalizeDateUTC(req.query.startDate);
      endDate = normalizeDateUTC(req.query.endDate);
      if (!startDate || !endDate || endDate < startDate) {
        return res.status(400).json({ success: false, message: 'Invalid report date range.' });
      }
    } else {
      const range = getDateRangeForPeriod(period, req.query.date);
      startDate = range.startDate;
      endDate = range.endDate;
    }

    const match = { ...filter, date: { $gte: startDate, $lte: endDate } };
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      match.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }
    if (req.query.classId && isValidObjectId(req.query.classId)) {
      match.classId = new mongoose.Types.ObjectId(req.query.classId);
    }
    if (req.query.sectionId && isValidObjectId(req.query.sectionId)) {
      match.sectionId = new mongoose.Types.ObjectId(req.query.sectionId);
    }

    const [facet] = await StudentAttendance.aggregate([
      { $match: match },
      {
        $facet: {
          statusCounts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          dailyTrend: [
            {
              $group: {
                _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
                present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
                absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
                late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
                leave: { $sum: { $cond: [{ $eq: ['$status', 'leave'] }, 1, 0] } },
              },
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 0, date: '$_id', present: 1, absent: 1, late: 1, leave: 1 } },
          ],
          classWise: [
            {
              $group: {
                _id: '$classId',
                present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
                absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
                late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
                leave: { $sum: { $cond: [{ $eq: ['$status', 'leave'] }, 1, 0] } },
              },
            },
            {
              $lookup: { from: 'classes', localField: '_id', foreignField: '_id', as: 'cls' },
            },
            {
              $project: {
                _id: 0,
                classId: '$_id',
                className: { $ifNull: [{ $arrayElemAt: ['$cls.name', 0] }, 'Unknown'] },
                present: 1,
                absent: 1,
                late: 1,
                leave: 1,
              },
            },
            { $sort: { className: 1 } },
          ],
          sectionWise: [
            {
              $group: {
                _id: { classId: '$classId', sectionId: '$sectionId' },
                present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
                absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
                late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
                leave: { $sum: { $cond: [{ $eq: ['$status', 'leave'] }, 1, 0] } },
              },
            },
            { $lookup: { from: 'classes', localField: '_id.classId', foreignField: '_id', as: 'cls' } },
            { $lookup: { from: 'sections', localField: '_id.sectionId', foreignField: '_id', as: 'sec' } },
            {
              $project: {
                _id: 0,
                className: { $ifNull: [{ $arrayElemAt: ['$cls.name', 0] }, 'Unknown'] },
                sectionName: { $ifNull: [{ $arrayElemAt: ['$sec.name', 0] }, 'Unknown'] },
                present: 1,
                absent: 1,
                late: 1,
                leave: 1,
              },
            },
            { $sort: { className: 1, sectionName: 1 } },
          ],
        },
      },
    ]);

    const counts = { present: 0, absent: 0, late: 0, leave: 0 };
    ((facet && facet.statusCounts) || []).forEach((row) => {
      if (Object.prototype.hasOwnProperty.call(counts, row._id)) counts[row._id] = row.count;
    });

    const totalEnrolled = await Student.countDocuments({ ...filter, isDeleted: false, status: 'Active' });

    const absences = await StudentAttendance.find({ ...match, status: 'absent' })
      .populate('studentId', 'firstName lastName admissionNumber')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .sort({ date: -1 })
      .limit(50);

    return res.status(200).json({
      success: true,
      report: {
        period,
        startDate,
        endDate,
        totalEnrolled,
        summary: calculateAttendanceStats(counts),
        dailyTrend: (facet && facet.dailyTrend) || [],
        classWise: ((facet && facet.classWise) || []).map((c) => ({ ...c, ...calculateAttendanceStats(c) })),
        sectionWise: ((facet && facet.sectionWise) || []).map((s) => ({ ...s, ...calculateAttendanceStats(s) })),
        absences,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/student-attendance/student/:studentId
 */
async function getAttendanceByStudent(req, res, next) {
  try {
    if (!isValidObjectId(req.params.studentId)) {
      return res.status(400).json({ success: false, message: 'Invalid studentId.' });
    }
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    const student = await Student.findOne({ ...filter, _id: req.params.studentId, isDeleted: false });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found or access denied.' });

    if (req.user.role === ROLES.STUDENT && (!student.userId || student.userId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (req.user.role === ROLES.PARENT && !(student.linkedParentIds || []).some((pid) => pid.toString() === req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const attFilter = { schoolId: student.schoolId, studentId: student._id };
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      attFilter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }

    const records = await StudentAttendance.find(attFilter)
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .sort({ date: -1 })
      .limit(200);

    const counts = { present: 0, absent: 0, late: 0, leave: 0 };
    records.forEach((r) => {
      if (Object.prototype.hasOwnProperty.call(counts, r.status)) counts[r.status] += 1;
    });

    return res.status(200).json({
      success: true,
      student: { id: student._id.toString(), fullName: student.fullName, admissionNumber: student.admissionNumber },
      summary: calculateAttendanceStats(counts),
      records,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/student-attendance/:id
 */
async function getStudentAttendanceById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid attendance record ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const record = await StudentAttendance.findOne(filter)
      .populate('studentId', 'firstName lastName admissionNumber userId linkedParentIds')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('markedBy', 'fullName')
      .populate('updatedBy', 'fullName')
      .populate('auditHistory.changedBy', 'fullName');

    if (!record) return res.status(404).json({ success: false, message: 'Attendance record not found.' });

    if (req.user.role === ROLES.STUDENT && (!record.studentId.userId || record.studentId.userId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (req.user.role === ROLES.PARENT && !(record.studentId.linkedParentIds || []).some((p) => p.toString() === req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    return res.status(200).json({ success: true, record });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/student-attendance/:id
 * Corrects an existing attendance record and records full audit trail.
 */
async function updateStudentAttendance(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid attendance record ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const record = await StudentAttendance.findOne(filter);
    if (!record) return res.status(404).json({ success: false, message: 'Attendance record not found.' });

    const allowed = await verifyTeacherClassAccess(req.user, {
      schoolId: record.schoolId,
      classId: record.classId,
      sectionId: record.sectionId,
      academicSessionId: record.academicSessionId,
    });
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Access denied for this class attendance record.' });
    }

    const newStatus = req.body && req.body.status ? String(req.body.status).trim().toLowerCase() : record.status;
    const correctionReason = req.body && req.body.correctionReason ? String(req.body.correctionReason).trim() : '';

    if (!StudentAttendance.STATUSES.includes(newStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid attendance status.' });
    }
    if (!correctionReason || correctionReason.length < 3) {
      return res.status(400).json({
        success: false,
        message: 'A correctionReason (at least 3 characters) is required for attendance corrections.',
      });
    }

    record.auditHistory.push({
      previousStatus: record.status,
      newStatus,
      changedBy: req.user._id,
      reason: correctionReason,
      changedAt: new Date(),
    });

    record.status = newStatus;
    if (req.body.arrivalTime !== undefined) record.arrivalTime = String(req.body.arrivalTime).trim();
    if (req.body.remarks !== undefined) record.remarks = String(req.body.remarks).trim();
    record.correctionReason = correctionReason;
    record.updatedBy = req.user._id;
    await record.save();

    return res.status(200).json({
      success: true,
      message: 'Attendance corrected and audit trail recorded.',
      record,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  bulkMarkStudentAttendance,
  getStudentAttendance,
  getStudentAttendanceReport,
  getAttendanceByStudent,
  getStudentAttendanceById,
  updateStudentAttendance,
};
