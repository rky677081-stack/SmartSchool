const mongoose = require('mongoose');
const ExamSchedule = require('../models/ExamSchedule');
const Examination = require('../models/Examination');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const {
  isValidObjectId,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');
const { normalizeDateUTC } = require('../utils/attendanceUtils');
const { isValidTimeRange, timeToMinutes } = require('../utils/examUtils');

async function hasTimeConflict({ schoolId, classId, sectionId, examDate, startTime, endTime, excludeId = null }) {
  const existing = await ExamSchedule.find({
    schoolId,
    classId,
    examDate,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    $or: sectionId ? [{ sectionId }, { sectionId: null }] : [{ sectionId: null }, { sectionId: { $ne: null } }],
  }).select('startTime endTime subjectId');

  const sNew = timeToMinutes(startTime);
  const eNew = timeToMinutes(endTime);
  return existing.some((item) => {
    const sOld = timeToMinutes(item.startTime);
    const eOld = timeToMinutes(item.endTime);
    return sNew < eOld && sOld < eNew;
  });
}

async function createExamSchedule(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const {
      examinationId,
      classId,
      sectionId = null,
      subjectId,
      examDate,
      startTime,
      endTime,
      maximumMarks,
      passingMarks,
      roomNumber = '',
      instructions = '',
    } = req.body || {};

    if (!isValidObjectId(examinationId) || !isValidObjectId(classId) || !isValidObjectId(subjectId)) {
      return res.status(400).json({ success: false, message: 'Valid examinationId, classId, and subjectId are required.' });
    }

    const normalizedDate = normalizeDateUTC(examDate);
    if (!normalizedDate) return res.status(400).json({ success: false, message: 'Invalid examDate.' });
    if (!isValidTimeRange(startTime, endTime)) {
      return res.status(400).json({ success: false, message: 'Valid HH:MM startTime and endTime (end > start) are required.' });
    }

    const [exam, classItem, subject] = await Promise.all([
      Examination.findOne({ _id: examinationId, schoolId }),
      ClassModel.findOne({ _id: classId, schoolId }),
      Subject.findOne({ _id: subjectId, schoolId }),
    ]);

    if (!exam) return res.status(404).json({ success: false, message: 'Examination not found in this school.' });
    if (exam.status === 'published') {
      return res.status(400).json({ success: false, message: 'Cannot modify schedule of a published examination.' });
    }
    if (!classItem) return res.status(404).json({ success: false, message: 'Class not found in this school.' });
    if (!subject) return res.status(404).json({ success: false, message: 'Subject not found in this school.' });

    // Ensure subject belongs to class if subject has classIds configured
    if (Array.isArray(subject.classIds) && subject.classIds.length > 0) {
      const assigned = subject.classIds.some((cid) => cid.toString() === classItem._id.toString());
      if (!assigned) {
        return res.status(400).json({
          success: false,
          message: `Subject "${subject.name}" is not assigned to class "${classItem.name}".`,
        });
      }
    }

    let section = null;
    if (sectionId) {
      if (!isValidObjectId(sectionId)) return res.status(400).json({ success: false, message: 'Invalid sectionId.' });
      section = await Section.findOne({ _id: sectionId, schoolId, classId: classItem._id });
      if (!section) return res.status(400).json({ success: false, message: 'Section does not belong to selected class/school.' });
    }

    const conflict = await hasTimeConflict({
      schoolId,
      classId: classItem._id,
      sectionId: section ? section._id : null,
      examDate: normalizedDate,
      startTime,
      endTime,
    });
    if (conflict) {
      return res.status(409).json({
        success: false,
        message: 'Schedule conflict: another exam is already scheduled for this class/section during that time slot.',
      });
    }

    const maxM = maximumMarks !== undefined ? Number(maximumMarks) : subject.maximumMarks;
    const passM = passingMarks !== undefined ? Number(passingMarks) : subject.passingMarks;

    const schedule = await ExamSchedule.create({
      examinationId: exam._id,
      academicSessionId: exam.academicSessionId,
      schoolId,
      classId: classItem._id,
      sectionId: section ? section._id : null,
      subjectId: subject._id,
      examDate: normalizedDate,
      startTime: String(startTime).trim(),
      endTime: String(endTime).trim(),
      maximumMarks: maxM,
      passingMarks: passM,
      roomNumber,
      instructions,
    });

    const populated = await ExamSchedule.findById(schedule._id)
      .populate('examinationId', 'name examType status')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name code');

    return res.status(201).json({
      success: true,
      message: 'Exam schedule created successfully.',
      schedule: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Duplicate schedule for this examination, class, section, and subject.');
    if (handled) return handled;
    return next(err);
  }
}

async function getExamSchedules(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.query.examinationId && isValidObjectId(req.query.examinationId)) {
      filter.examinationId = new mongoose.Types.ObjectId(req.query.examinationId);
    }
    if (req.query.classId && isValidObjectId(req.query.classId)) {
      filter.classId = new mongoose.Types.ObjectId(req.query.classId);
    }
    if (req.query.sectionId && isValidObjectId(req.query.sectionId)) {
      filter.sectionId = new mongoose.Types.ObjectId(req.query.sectionId);
    }
    if (req.query.subjectId && isValidObjectId(req.query.subjectId)) {
      filter.subjectId = new mongoose.Types.ObjectId(req.query.subjectId);
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, schedules] = await Promise.all([
      ExamSchedule.countDocuments(filter),
      ExamSchedule.find(filter)
        .populate('examinationId', 'name examType status')
        .populate('classId', 'name')
        .populate('sectionId', 'name')
        .populate('subjectId', 'name code')
        .sort({ examDate: 1, startTime: 1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      schedules,
      pagination: paginationMeta(total, page, limit, schedules.length),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateExamSchedule(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid schedule ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const schedule = await ExamSchedule.findOne(filter);
    if (!schedule) return res.status(404).json({ success: false, message: 'Exam schedule not found.' });

    if (req.body.examDate !== undefined) {
      const dt = normalizeDateUTC(req.body.examDate);
      if (!dt) return res.status(400).json({ success: false, message: 'Invalid examDate.' });
      schedule.examDate = dt;
    }
    if (req.body.startTime !== undefined) schedule.startTime = String(req.body.startTime).trim();
    if (req.body.endTime !== undefined) schedule.endTime = String(req.body.endTime).trim();
    if (req.body.maximumMarks !== undefined) schedule.maximumMarks = Number(req.body.maximumMarks);
    if (req.body.passingMarks !== undefined) schedule.passingMarks = Number(req.body.passingMarks);
    if (req.body.roomNumber !== undefined) schedule.roomNumber = String(req.body.roomNumber).trim();
    if (req.body.instructions !== undefined) schedule.instructions = String(req.body.instructions).trim();

    const conflict = await hasTimeConflict({
      schoolId: schedule.schoolId,
      classId: schedule.classId,
      sectionId: schedule.sectionId,
      examDate: schedule.examDate,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      excludeId: schedule._id,
    });
    if (conflict) {
      return res.status(409).json({ success: false, message: 'Updated time slot conflicts with another exam.' });
    }

    await schedule.save();
    return res.status(200).json({ success: true, message: 'Schedule updated.', schedule });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Duplicate schedule entry.');
    if (handled) return handled;
    return next(err);
  }
}

async function deleteExamSchedule(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid schedule ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const deleted = await ExamSchedule.findOneAndDelete(filter);
    if (!deleted) return res.status(404).json({ success: false, message: 'Exam schedule not found.' });

    return res.status(200).json({ success: true, message: 'Exam schedule deleted.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createExamSchedule,
  getExamSchedules,
  updateExamSchedule,
  deleteExamSchedule,
};
