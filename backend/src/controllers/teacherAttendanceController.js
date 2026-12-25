const mongoose = require('mongoose');
const TeacherAttendance = require('../models/TeacherAttendance');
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
const {
  normalizeDateUTC,
  getDateRangeForPeriod,
  calculateAttendanceStats,
} = require('../utils/attendanceUtils');

/**
 * POST /api/teacher-attendance/bulk
 */
async function bulkMarkTeacherAttendance(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { date, records } = req.body || {};
    const normalizedDate = normalizeDateUTC(date);
    if (!normalizedDate) {
      return res.status(400).json({ success: false, message: 'A valid date (YYYY-MM-DD) is required.' });
    }
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one teacher record is required.' });
    }

    const teacherIds = [...new Set(records.map((r) => (r && r.teacherId ? String(r.teacherId).trim() : '')))];
    if (teacherIds.some((id) => !isValidObjectId(id))) {
      return res.status(400).json({ success: false, message: 'One or more teacherIds are invalid.' });
    }

    const validTeachers = await Teacher.find({ _id: { $in: teacherIds }, schoolId, isArchived: false }).select('_id');
    if (validTeachers.length !== teacherIds.length) {
      return res.status(400).json({ success: false, message: 'One or more staff members do not belong to this school.' });
    }

    const existing = await TeacherAttendance.countDocuments({
      schoolId,
      teacherId: { $in: teacherIds },
      date: normalizedDate,
    });
    if (existing > 0) {
      return res.status(409).json({
        success: false,
        message: `Attendance already marked for ${existing} staff member(s) on this date.`,
      });
    }

    const docs = [];
    const seen = new Set();
    for (const r of records) {
      const tid = String(r.teacherId).trim();
      if (seen.has(tid)) continue;
      seen.add(tid);

      const attStatus = String(r.status || '').trim().toLowerCase();
      if (!TeacherAttendance.STATUSES.includes(attStatus)) {
        return res.status(400).json({ success: false, message: `Invalid status "${r.status}".` });
      }

      docs.push({
        teacherId: new mongoose.Types.ObjectId(tid),
        schoolId,
        date: normalizedDate,
        status: attStatus,
        checkIn: r.checkIn ? String(r.checkIn).trim() : '',
        checkOut: r.checkOut ? String(r.checkOut).trim() : '',
        remarks: r.remarks ? String(r.remarks).trim() : '',
        markedBy: req.user._id,
      });
    }

    const inserted = await TeacherAttendance.insertMany(docs, { ordered: true });
    return res.status(201).json({
      success: true,
      message: `Teacher attendance marked for ${inserted.length} staff member(s).`,
      count: inserted.length,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Duplicate teacher attendance for this date.');
    if (handled) return handled;
    return next(err);
  }
}

/**
 * GET /api/teacher-attendance
 */
async function getTeacherAttendance(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.user.role === ROLES.TEACHER) {
      const self = await Teacher.findOne({ userId: req.user._id, schoolId: filter.schoolId }).select('_id');
      if (!self) return res.status(200).json({ success: true, records: [], pagination: paginationMeta(0, 1, 20, 0) });
      filter.teacherId = self._id;
    } else if (req.query.teacherId && isValidObjectId(req.query.teacherId)) {
      filter.teacherId = new mongoose.Types.ObjectId(req.query.teacherId);
    }

    if (req.query.status && TeacherAttendance.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.date) {
      const dt = normalizeDateUTC(req.query.date);
      if (!dt) return res.status(400).json({ success: false, message: 'Invalid date format.' });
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
      TeacherAttendance.countDocuments(filter),
      TeacherAttendance.find(filter)
        .populate('teacherId', 'firstName lastName employeeId designation department')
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
 * PUT /api/teacher-attendance/:id
 */
async function updateTeacherAttendance(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid teacher attendance ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const record = await TeacherAttendance.findOne(filter);
    if (!record) return res.status(404).json({ success: false, message: 'Record not found.' });

    const newStatus = req.body.status ? String(req.body.status).trim().toLowerCase() : record.status;
    const correctionReason = req.body.correctionReason ? String(req.body.correctionReason).trim() : '';

    if (!TeacherAttendance.STATUSES.includes(newStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid status.' });
    }
    if (!correctionReason || correctionReason.length < 3) {
      return res.status(400).json({
        success: false,
        message: 'A correctionReason (at least 3 characters) is required.',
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
    if (req.body.checkIn !== undefined) record.checkIn = String(req.body.checkIn).trim();
    if (req.body.checkOut !== undefined) record.checkOut = String(req.body.checkOut).trim();
    if (req.body.remarks !== undefined) record.remarks = String(req.body.remarks).trim();
    record.correctionReason = correctionReason;
    record.updatedBy = req.user._id;
    await record.save();

    return res.status(200).json({
      success: true,
      message: 'Teacher attendance corrected successfully.',
      record,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/teacher-attendance/report
 */
async function getTeacherAttendanceReport(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    const period = ['daily', 'weekly', 'monthly'].includes(req.query.period) ? req.query.period : 'monthly';
    const { startDate, endDate } =
      req.query.startDate && req.query.endDate
        ? { startDate: normalizeDateUTC(req.query.startDate), endDate: normalizeDateUTC(req.query.endDate) }
        : getDateRangeForPeriod(period, req.query.date);

    if (!startDate || !endDate || endDate < startDate) {
      return res.status(400).json({ success: false, message: 'Invalid date range.' });
    }

    const countsRows = await TeacherAttendance.aggregate([
      { $match: { ...filter, date: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const counts = { present: 0, absent: 0, late: 0, leave: 0 };
    countsRows.forEach((r) => {
      if (Object.prototype.hasOwnProperty.call(counts, r._id)) counts[r._id] = r.count;
    });

    const totalStaff = await Teacher.countDocuments({ ...filter, isArchived: false, status: 'Active' });

    return res.status(200).json({
      success: true,
      report: {
        period,
        startDate,
        endDate,
        totalStaff,
        summary: calculateAttendanceStats(counts),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  bulkMarkTeacherAttendance,
  getTeacherAttendance,
  updateTeacherAttendance,
  getTeacherAttendanceReport,
};
