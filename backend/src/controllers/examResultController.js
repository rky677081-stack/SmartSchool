const mongoose = require('mongoose');
const ExamResult = require('../models/ExamResult');
const Examination = require('../models/Examination');
const ExamSchedule = require('../models/ExamSchedule');
const GradeScale = require('../models/GradeScale');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const TeacherAssignment = require('../models/TeacherAssignment');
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
  computeResultServerSide,
  resolveGrade,
  streamReportCardPdf,
} = require('../utils/examUtils');

async function getSchoolGradeScales(schoolId, academicSessionId) {
  const sessionScales = await GradeScale.find({ schoolId, academicSessionId }).sort({ minimumPercentage: -1 });
  if (sessionScales.length) return sessionScales;
  return GradeScale.find({ schoolId, academicSessionId: null }).sort({ minimumPercentage: -1 });
}

async function verifyTeacherSubjectAccess(user, schedule) {
  if (user.role === ROLES.SUPER_ADMIN || user.role === ROLES.SCHOOL_ADMIN) return true;
  if (user.role !== ROLES.TEACHER) return false;

  const teacher = await Teacher.findOne({ userId: user._id, schoolId: schedule.schoolId, isArchived: false }).select('_id');
  if (!teacher) return false;

  const match = await TeacherAssignment.findOne({
    teacherId: teacher._id,
    schoolId: schedule.schoolId,
    academicSessionId: schedule.academicSessionId,
    classId: schedule.classId,
    status: 'active',
    $and: [
      { $or: [{ subjectId: schedule.subjectId }, { subjectId: null }] },
      { $or: schedule.sectionId ? [{ sectionId: schedule.sectionId }, { sectionId: null }] : [{ sectionId: null }, { sectionId: { $ne: null } }] },
    ],
  }).select('_id');

  return Boolean(match);
}

/**
 * POST /api/exam-results/bulk
 * Calculates total, percentage, grade, and pass/fail STRICTLY on the backend.
 */
async function bulkEnterResults(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { examScheduleId, records } = req.body || {};
    if (!isValidObjectId(examScheduleId)) {
      return res.status(400).json({ success: false, message: 'A valid examScheduleId is required.' });
    }
    if (!Array.isArray(records) || !records.length) {
      return res.status(400).json({ success: false, message: 'At least one student marks entry is required.' });
    }

    const schedule = await ExamSchedule.findOne({ _id: examScheduleId, schoolId });
    if (!schedule) return res.status(404).json({ success: false, message: 'Exam schedule not found in this school.' });

    const examination = await Examination.findById(schedule.examinationId);
    if (!examination) return res.status(404).json({ success: false, message: 'Examination not found.' });
    if (examination.status === 'published') {
      return res.status(400).json({
        success: false,
        message: 'Results are already published. Use authorized correction workflow for individual edits.',
      });
    }

    const allowed = await verifyTeacherSubjectAccess(req.user, schedule);
    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: 'Teachers can only enter marks for assigned classes and subjects.',
      });
    }

    const studentIds = [...new Set(records.map((r) => (r && r.studentId ? String(r.studentId).trim() : '')))];
    if (studentIds.some((id) => !isValidObjectId(id))) {
      return res.status(400).json({ success: false, message: 'One or more studentIds are invalid.' });
    }

    const validStudents = await Student.find({ _id: { $in: studentIds }, schoolId, isDeleted: false }).select('_id');
    if (validStudents.length !== studentIds.length) {
      return res.status(400).json({ success: false, message: 'One or more students do not belong to this school.' });
    }

    const existingCount = await ExamResult.countDocuments({
      schoolId,
      examScheduleId: schedule._id,
      studentId: { $in: studentIds },
    });
    if (existingCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Results already exist for ${existingCount} student(s) on this exam schedule.`,
      });
    }

    const gradeScales = await getSchoolGradeScales(schoolId, schedule.academicSessionId);
    const docs = [];
    const seen = new Set();

    for (const r of records) {
      const sid = String(r.studentId).trim();
      if (seen.has(sid)) continue;
      seen.add(sid);

      let computed;
      try {
        computed = computeResultServerSide({
          theoryMarks: r.theoryMarks,
          practicalMarks: r.practicalMarks,
          internalMarks: r.internalMarks,
          isAbsent: Boolean(r.isAbsent),
          maximumMarks: schedule.maximumMarks,
          passingMarks: schedule.passingMarks,
          gradeScales,
        });
      } catch (calcErr) {
        return res.status(400).json({ success: false, message: calcErr.message });
      }

      docs.push({
        examinationId: schedule.examinationId,
        examScheduleId: schedule._id,
        studentId: new mongoose.Types.ObjectId(sid),
        schoolId,
        academicSessionId: schedule.academicSessionId,
        classId: schedule.classId,
        sectionId: schedule.sectionId,
        theoryMarks: computed.theoryMarks,
        practicalMarks: computed.practicalMarks,
        internalMarks: computed.internalMarks,
        totalMarks: computed.totalMarks,
        percentage: computed.percentage,
        grade: computed.grade,
        resultStatus: computed.resultStatus,
        remarks: r.remarks ? String(r.remarks).trim() : '',
        enteredBy: req.user._id,
      });
    }

    const inserted = await ExamResult.insertMany(docs, { ordered: true });
    return res.status(201).json({
      success: true,
      message: `Marks saved and calculated for ${inserted.length} student(s).`,
      count: inserted.length,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Duplicate result entry for this exam schedule.');
    if (handled) return handled;
    return next(err);
  }
}

/**
 * GET /api/exam-results/analytics
 */
async function getExamAnalytics(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    const examFilter = { ...filter };
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      examFilter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }

    const resultFilter = { ...examFilter };
    if (req.query.examinationId && isValidObjectId(req.query.examinationId)) {
      resultFilter.examinationId = new mongoose.Types.ObjectId(req.query.examinationId);
    }

    // Students/Parents see analytics only for published exams
    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const pubExams = await Examination.find({ ...examFilter, status: 'published' }).select('_id');
      resultFilter.examinationId = { $in: pubExams.map((e) => e._id) };
    }

    const [totalExaminations, publishedExaminations, facetResult] = await Promise.all([
      Examination.countDocuments(examFilter),
      Examination.countDocuments({ ...examFilter, status: 'published' }),
      ExamResult.aggregate([
        { $match: resultFilter },
        {
          $facet: {
            overall: [
              {
                $group: {
                  _id: null,
                  studentsAppeared: { $sum: { $cond: [{ $ne: ['$resultStatus', 'absent'] }, 1, 0] } },
                  passCount: { $sum: { $cond: [{ $eq: ['$resultStatus', 'pass'] }, 1, 0] } },
                  failCount: { $sum: { $cond: [{ $eq: ['$resultStatus', 'fail'] }, 1, 0] } },
                  absentCount: { $sum: { $cond: [{ $eq: ['$resultStatus', 'absent'] }, 1, 0] } },
                  avgPercentage: { $avg: '$percentage' },
                },
              },
            ],
            subjectWise: [
              { $lookup: { from: 'examschedules', localField: 'examScheduleId', foreignField: '_id', as: 'sched' } },
              { $unwind: '$sched' },
              { $lookup: { from: 'subjects', localField: 'sched.subjectId', foreignField: '_id', as: 'subj' } },
              {
                $group: {
                  _id: '$sched.subjectId',
                  subjectName: { $first: { $ifNull: [{ $arrayElemAt: ['$subj.name', 0] }, 'Unknown'] } },
                  avgPercentage: { $avg: '$percentage' },
                  passCount: { $sum: { $cond: [{ $eq: ['$resultStatus', 'pass'] }, 1, 0] } },
                  total: { $sum: 1 },
                },
              },
              { $sort: { avgPercentage: -1 } },
              { $project: { _id: 0, subjectName: 1, avgPercentage: { $round: ['$avgPercentage', 1] }, passCount: 1, total: 1 } },
            ],
            classWise: [
              { $lookup: { from: 'classes', localField: 'classId', foreignField: '_id', as: 'cls' } },
              {
                $group: {
                  _id: '$classId',
                  className: { $first: { $ifNull: [{ $arrayElemAt: ['$cls.name', 0] }, 'Unknown'] } },
                  avgPercentage: { $avg: '$percentage' },
                  passCount: { $sum: { $cond: [{ $eq: ['$resultStatus', 'pass'] }, 1, 0] } },
                  total: { $sum: 1 },
                },
              },
              { $sort: { className: 1 } },
              { $project: { _id: 0, className: 1, avgPercentage: { $round: ['$avgPercentage', 1] }, passCount: 1, total: 1 } },
            ],
            topPerformers: [
              { $match: { resultStatus: { $ne: 'absent' } } },
              { $group: { _id: '$studentId', avgPercentage: { $avg: '$percentage' }, subjects: { $sum: 1 } } },
              { $sort: { avgPercentage: -1 } },
              { $limit: 5 },
              { $lookup: { from: 'students', localField: '_id', foreignField: '_id', as: 'stu' } },
              {
                $project: {
                  _id: 0,
                  studentId: '$_id',
                  studentName: {
                    $concat: [
                      { $ifNull: [{ $arrayElemAt: ['$stu.firstName', 0] }, ''] },
                      ' ',
                      { $ifNull: [{ $arrayElemAt: ['$stu.lastName', 0] }, ''] },
                    ],
                  },
                  admissionNumber: { $ifNull: [{ $arrayElemAt: ['$stu.admissionNumber', 0] }, ''] },
                  avgPercentage: { $round: ['$avgPercentage', 1] },
                  subjects: 1,
                },
              },
            ],
          },
        },
      ]),
    ]);

    const overall = (facetResult && facetResult[0] && facetResult[0].overall && facetResult[0].overall[0]) || {
      studentsAppeared: 0,
      passCount: 0,
      failCount: 0,
      absentCount: 0,
      avgPercentage: 0,
    };

    const appeared = overall.studentsAppeared || 0;
    const passPercentage = appeared === 0 ? 0 : Number(((overall.passCount / appeared) * 100).toFixed(1));
    const failPercentage = appeared === 0 ? 0 : Number(((overall.failCount / appeared) * 100).toFixed(1));

    const canSeeRanking = [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER].includes(req.user.role);

    return res.status(200).json({
      success: true,
      analytics: {
        totalExaminations,
        publishedExaminations,
        studentsAppeared: appeared,
        passCount: overall.passCount,
        failCount: overall.failCount,
        absentCount: overall.absentCount,
        passPercentage,
        failPercentage,
        avgPercentage: Number((overall.avgPercentage || 0).toFixed(1)),
        subjectWisePerformance: (facetResult && facetResult[0] && facetResult[0].subjectWise) || [],
        classWisePerformance: (facetResult && facetResult[0] && facetResult[0].classWise) || [],
        topPerformers: canSeeRanking ? (facetResult && facetResult[0] && facetResult[0].topPerformers) || [] : [],
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getExamResults(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.user.role === ROLES.STUDENT) {
      const own = await Student.findOne({ userId: req.user._id, schoolId: filter.schoolId, isDeleted: false }).select('_id');
      const pubExams = await Examination.find({ schoolId: filter.schoolId, status: 'published' }).select('_id');
      filter.studentId = own ? own._id : null;
      filter.examinationId = { $in: pubExams.map((e) => e._id) };
    } else if (req.user.role === ROLES.PARENT) {
      const kids = await Student.find({ linkedParentIds: req.user._id, schoolId: filter.schoolId, isDeleted: false }).select('_id');
      const pubExams = await Examination.find({ schoolId: filter.schoolId, status: 'published' }).select('_id');
      filter.studentId = { $in: kids.map((k) => k._id) };
      filter.examinationId = { $in: pubExams.map((e) => e._id) };
    }

    if (req.query.examinationId && isValidObjectId(req.query.examinationId)) {
      if (req.user.role !== ROLES.STUDENT && req.user.role !== ROLES.PARENT) {
        filter.examinationId = new mongoose.Types.ObjectId(req.query.examinationId);
      }
    }
    if (req.query.examScheduleId && isValidObjectId(req.query.examScheduleId)) {
      filter.examScheduleId = new mongoose.Types.ObjectId(req.query.examScheduleId);
    }
    if (req.query.classId && isValidObjectId(req.query.classId)) {
      filter.classId = new mongoose.Types.ObjectId(req.query.classId);
    }
    if (req.query.studentId && isValidObjectId(req.query.studentId) && [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER].includes(req.user.role)) {
      filter.studentId = new mongoose.Types.ObjectId(req.query.studentId);
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, results] = await Promise.all([
      ExamResult.countDocuments(filter),
      ExamResult.find(filter)
        .populate('studentId', 'firstName lastName admissionNumber')
        .populate('examinationId', 'name examType status publishedAt')
        .populate({
          path: 'examScheduleId',
          select: 'maximumMarks passingMarks subjectId examDate',
          populate: { path: 'subjectId', select: 'name code' },
        })
        .populate('classId', 'name')
        .populate('sectionId', 'name')
        .populate('verifiedBy', 'fullName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      results,
      pagination: paginationMeta(total, page, limit, results.length),
    });
  } catch (err) {
    return next(err);
  }
}

async function getExamResultById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid result ID.' });
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const result = await ExamResult.findOne(filter)
      .populate('studentId', 'firstName lastName admissionNumber userId linkedParentIds')
      .populate('examinationId', 'name examType status')
      .populate({ path: 'examScheduleId', populate: { path: 'subjectId', select: 'name code' } })
      .populate('auditHistory.changedBy', 'fullName');

    if (!result) return res.status(404).json({ success: false, message: 'Result not found.' });

    if (req.user.role === ROLES.STUDENT && (result.examinationId.status !== 'published' || !result.studentId.userId || result.studentId.userId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (req.user.role === ROLES.PARENT && (result.examinationId.status !== 'published' || !(result.studentId.linkedParentIds || []).some((p) => p.toString() === req.user._id.toString()))) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    return res.status(200).json({ success: true, result });
  } catch (err) {
    return next(err);
  }
}

async function updateExamResult(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid result ID.' });
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const result = await ExamResult.findOne(filter);
    if (!result) return res.status(404).json({ success: false, message: 'Result not found.' });

    const [examination, schedule] = await Promise.all([
      Examination.findById(result.examinationId),
      ExamSchedule.findById(result.examScheduleId),
    ]);

    if (!examination || !schedule) return res.status(404).json({ success: false, message: 'Associated exam/schedule not found.' });

    // Published results cannot be modified silently by teachers
    if (examination.status === 'published' && req.user.role !== ROLES.SUPER_ADMIN && req.user.role !== ROLES.SCHOOL_ADMIN) {
      return res.status(403).json({
        success: false,
        message: 'Published results can only be corrected by authorized administrators.',
      });
    }

    const correctionReason = req.body && req.body.correctionReason ? String(req.body.correctionReason).trim() : '';
    if (!correctionReason || correctionReason.length < 3) {
      return res.status(400).json({ success: false, message: 'A correctionReason (min 3 characters) is required.' });
    }

    const gradeScales = await getSchoolGradeScales(result.schoolId, result.academicSessionId);
    let computed;
    try {
      computed = computeResultServerSide({
        theoryMarks: req.body.theoryMarks !== undefined ? req.body.theoryMarks : result.theoryMarks,
        practicalMarks: req.body.practicalMarks !== undefined ? req.body.practicalMarks : result.practicalMarks,
        internalMarks: req.body.internalMarks !== undefined ? req.body.internalMarks : result.internalMarks,
        isAbsent: req.body.isAbsent !== undefined ? Boolean(req.body.isAbsent) : result.resultStatus === 'absent',
        maximumMarks: schedule.maximumMarks,
        passingMarks: schedule.passingMarks,
        gradeScales,
      });
    } catch (calcErr) {
      return res.status(400).json({ success: false, message: calcErr.message });
    }

    result.auditHistory.push({
      previousTotal: result.totalMarks,
      newTotal: computed.totalMarks,
      previousStatus: result.resultStatus,
      newStatus: computed.resultStatus,
      changedBy: req.user._id,
      reason: correctionReason,
      changedAt: new Date(),
    });

    result.theoryMarks = computed.theoryMarks;
    result.practicalMarks = computed.practicalMarks;
    result.internalMarks = computed.internalMarks;
    result.totalMarks = computed.totalMarks;
    result.percentage = computed.percentage;
    result.grade = computed.grade;
    result.resultStatus = computed.resultStatus;
    if (req.body.remarks !== undefined) result.remarks = String(req.body.remarks).trim();
    result.correctionReason = correctionReason;
    await result.save();

    return res.status(200).json({ success: true, message: 'Result corrected with audit history.', result });
  } catch (err) {
    return next(err);
  }
}

async function verifyExamResult(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid result ID.' });
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const result = await ExamResult.findOneAndUpdate(
      filter,
      { $set: { verifiedBy: req.user._id, verifiedAt: new Date() } },
      { new: true }
    );
    if (!result) return res.status(404).json({ success: false, message: 'Result not found.' });

    return res.status(200).json({ success: true, message: 'Result verified.', result });
  } catch (err) {
    return next(err);
  }
}

async function getResultsByStudent(req, res, next) {
  try {
    if (!isValidObjectId(req.params.studentId)) return res.status(400).json({ success: false, message: 'Invalid studentId.' });
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    const student = await Student.findOne({ ...filter, _id: req.params.studentId, isDeleted: false });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found or access denied.' });

    if (req.user.role === ROLES.STUDENT && (!student.userId || student.userId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (req.user.role === ROLES.PARENT && !(student.linkedParentIds || []).some((p) => p.toString() === req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const rFilter = { schoolId: student.schoolId, studentId: student._id };
    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const pubExams = await Examination.find({ schoolId: student.schoolId, status: 'published' }).select('_id');
      rFilter.examinationId = { $in: pubExams.map((e) => e._id) };
    } else if (req.query.examinationId && isValidObjectId(req.query.examinationId)) {
      rFilter.examinationId = new mongoose.Types.ObjectId(req.query.examinationId);
    }

    const results = await ExamResult.find(rFilter)
      .populate('examinationId', 'name examType status publishedAt')
      .populate({ path: 'examScheduleId', select: 'maximumMarks passingMarks subjectId', populate: { path: 'subjectId', select: 'name code' } })
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, student: student.toSafeObject(), results });
  } catch (err) {
    return next(err);
  }
}

async function getResultsByClass(req, res, next) {
  try {
    if (!isValidObjectId(req.params.classId)) return res.status(400).json({ success: false, message: 'Invalid classId.' });
    const { filter, error } = buildSchoolFilter(req, { classId: new mongoose.Types.ObjectId(req.params.classId) });
    if (error) return res.status(403).json({ success: false, message: error });

    if (req.query.examinationId && isValidObjectId(req.query.examinationId)) {
      filter.examinationId = new mongoose.Types.ObjectId(req.query.examinationId);
    }

    const results = await ExamResult.find(filter)
      .populate('studentId', 'firstName lastName admissionNumber')
      .populate('examinationId', 'name examType status')
      .populate({ path: 'examScheduleId', select: 'maximumMarks passingMarks subjectId', populate: { path: 'subjectId', select: 'name code' } })
      .sort({ percentage: -1 });

    return res.status(200).json({ success: true, results });
  } catch (err) {
    return next(err);
  }
}

async function buildAuthorizedReportCardData(req) {
  const { studentId, examinationId } = req.params;
  if (!isValidObjectId(studentId) || !isValidObjectId(examinationId)) {
    return { status: 400, error: 'Invalid studentId or examinationId.' };
  }

  const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
  if (error) return { status: scopeStatus || 403, error };

  const [student, examination] = await Promise.all([
    Student.findOne({ ...filter, _id: studentId, isDeleted: false }),
    Examination.findOne({ ...filter, _id: examinationId }).populate('academicSessionId', 'name'),
  ]);

  if (!student || !examination) return { status: 404, error: 'Student or examination not found.' };

  if (req.user.role === ROLES.STUDENT) {
    if (!student.userId || student.userId.toString() !== req.user._id.toString()) {
      return { status: 403, error: 'Access denied.' };
    }
    if (examination.status !== 'published') return { status: 403, error: 'Report card not published yet.' };
  }
  if (req.user.role === ROLES.PARENT) {
    if (!(student.linkedParentIds || []).some((p) => p.toString() === req.user._id.toString())) {
      return { status: 403, error: 'Access denied.' };
    }
    if (examination.status !== 'published') return { status: 403, error: 'Report card not published yet.' };
  }

  const results = await ExamResult.find({
    schoolId: student.schoolId,
    studentId: student._id,
    examinationId: examination._id,
  }).populate({
    path: 'examScheduleId',
    select: 'maximumMarks passingMarks subjectId',
    populate: { path: 'subjectId', select: 'name code' },
  });

  if (!results.length) return { status: 404, error: 'No results found for this student in the selected examination.' };

  let totalObtained = 0;
  let totalMaximum = 0;
  let hasFailOrAbsent = false;

  const subjects = results.map((r) => {
    const maxM = r.examScheduleId ? r.examScheduleId.maximumMarks : 100;
    const passM = r.examScheduleId ? r.examScheduleId.passingMarks : 33;
    totalObtained += r.totalMarks;
    totalMaximum += maxM;
    if (r.resultStatus !== 'pass') hasFailOrAbsent = true;
    return {
      subjectName: (r.examScheduleId && r.examScheduleId.subjectId && r.examScheduleId.subjectId.name) || 'Subject',
      subjectCode: (r.examScheduleId && r.examScheduleId.subjectId && r.examScheduleId.subjectId.code) || '',
      theoryMarks: r.theoryMarks,
      practicalMarks: r.practicalMarks,
      internalMarks: r.internalMarks,
      totalMarks: r.totalMarks,
      maximumMarks: maxM,
      passingMarks: passM,
      percentage: r.percentage,
      grade: r.grade,
      resultStatus: r.resultStatus,
      remarks: r.remarks,
    };
  });

  const overallPercentage = totalMaximum === 0 ? 0 : Number(((totalObtained / totalMaximum) * 100).toFixed(2));
  const gradeScales = await getSchoolGradeScales(student.schoolId, examination.academicSessionId._id || examination.academicSessionId);
  const { grade, gradeRemarks } = resolveGrade(overallPercentage, gradeScales);

  return {
    report: {
      student: {
        id: student._id.toString(),
        fullName: student.fullName,
        admissionNumber: student.admissionNumber,
        className: student.classId,
        sectionName: student.sectionId,
      },
      examination: {
        id: examination._id.toString(),
        name: examination.name,
        examType: examination.examType,
        status: examination.status,
        publishedAt: examination.publishedAt,
        sessionName: (examination.academicSessionId && examination.academicSessionId.name) || student.academicSession,
      },
      subjects,
      summary: {
        totalObtained: Number(totalObtained.toFixed(2)),
        totalMaximum,
        overallPercentage,
        overallGrade: grade,
        overallStatus: hasFailOrAbsent ? 'FAIL' : 'PASS',
        teacherRemarks: gradeRemarks,
      },
    },
  };
}

async function getReportCard(req, res, next) {
  try {
    const out = await buildAuthorizedReportCardData(req);
    if (out.error) return res.status(out.status).json({ success: false, message: out.error });
    return res.status(200).json({ success: true, reportCard: out.report });
  } catch (err) {
    return next(err);
  }
}

async function downloadReportCardPdf(req, res, next) {
  try {
    const out = await buildAuthorizedReportCardData(req);
    if (out.error) return res.status(out.status).json({ success: false, message: out.error });
    return streamReportCardPdf(res, out.report);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  bulkEnterResults,
  getExamAnalytics,
  getExamResults,
  getExamResultById,
  updateExamResult,
  verifyExamResult,
  getResultsByStudent,
  getResultsByClass,
  getReportCard,
  downloadReportCardPdf,
};
