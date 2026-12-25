const mongoose = require('mongoose');
const Student = require('../models/Student');
const ParentStudent = require('../models/ParentStudent');
const StudentAttendance = require('../models/StudentAttendance');
const Examination = require('../models/Examination');
const ExamSchedule = require('../models/ExamSchedule');
const ExamResult = require('../models/ExamResult');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const FeeInvoice = require('../models/FeeInvoice');
const FeePayment = require('../models/FeePayment');
const FeeConcession = require('../models/FeeConcession');
const Timetable = require('../models/Timetable');
const Period = require('../models/Period');
const BookIssue = require('../models/BookIssue');
const Notification = require('../models/Notification');
const NotificationRead = require('../models/NotificationRead');
const { isValidObjectId } = require('../utils/schoolScope');
const { normalizeSchoolId } = require('../utils/validators');
const { roundMoney } = require('../utils/feeUtils');
const { computeLibraryFine } = require('../utils/part10Scope');
const { resolveGrade } = require('../utils/examUtils');
const { buildUserVisibilityFilter } = require('../controllers/notificationController');

/**
 * Resolves the single authenticated Student strictly via req.user._id + req.user.schoolId.
 * Never trusts any studentId supplied by the client.
 */
async function resolveAuthenticatedStudent(user) {
  if (!user || !user.schoolId) return null;
  return Student.findOne({
    userId: user._id,
    schoolId: normalizeSchoolId(user.schoolId),
    isDeleted: false,
  })
    .populate('academicSessionRef', 'name startDate endDate isCurrent status')
    .populate('classRef', 'name numericLevel')
    .populate('sectionRef', 'name');
}

/**
 * Lists all active children linked to an authenticated Parent user.
 * Checks ParentStudent collection AND falls back to legacy Student.linkedParentIds (same school only).
 */
async function getLinkedChildrenForParent(parentUser) {
  if (!parentUser || !parentUser.schoolId) return [];
  const schoolObjId = normalizeSchoolId(parentUser.schoolId);

  const links = await ParentStudent.find({
    schoolId: schoolObjId,
    parentUserId: parentUser._id,
    status: 'active',
  }).select('studentId relationship isPrimaryGuardian');

  const linkMap = new Map(links.map((l) => [String(l.studentId), l]));
  const linkStudentIds = links.map((l) => l.studentId);

  const query = {
    schoolId: schoolObjId,
    isDeleted: false,
    $or: [
      ...(linkStudentIds.length ? [{ _id: { $in: linkStudentIds } }] : []),
      { linkedParentIds: parentUser._id },
    ],
  };

  // Deactivated ParentStudent links MUST revoke access even if legacy linkedParentIds existed
  const revokedLinks = await ParentStudent.find({
    schoolId: schoolObjId,
    parentUserId: parentUser._id,
    status: 'inactive',
  }).select('studentId');
  const revokedSet = new Set(revokedLinks.map((r) => String(r.studentId)));

  const students = await Student.find(query)
    .populate('academicSessionRef', 'name isCurrent status')
    .populate('classRef', 'name numericLevel')
    .populate('sectionRef', 'name')
    .sort({ firstName: 1 });

  return students
    .filter((s) => !revokedSet.has(String(s._id)))
    .map((s) => {
      const link = linkMap.get(String(s._id));
      const safe = s.toSafeObject();
      safe.relationship = link ? link.relationship : s.guardianRelationship || 'Guardian';
      safe.isPrimaryGuardian = link ? Boolean(link.isPrimaryGuardian) : false;
      return safe;
    });
}

/**
 * Strictly validates that a Parent owns an active link to the requested studentId inside the same school.
 */
async function verifyParentOwnsStudent(parentUser, studentId) {
  if (!parentUser || !parentUser.schoolId) return null;
  if (!isValidObjectId(String(studentId || ''))) return null;

  const schoolObjId = normalizeSchoolId(parentUser.schoolId);
  const studentObjId = new mongoose.Types.ObjectId(String(studentId));

  // If explicitly deactivated in ParentStudent, deny immediately
  const explicitLink = await ParentStudent.findOne({
    schoolId: schoolObjId,
    parentUserId: parentUser._id,
    studentId: studentObjId,
  });

  if (explicitLink && explicitLink.status !== 'active') {
    return null;
  }

  const filter = {
    _id: studentObjId,
    schoolId: schoolObjId,
    isDeleted: false,
  };
  if (!explicitLink) {
    filter.linkedParentIds = parentUser._id;
  }

  return Student.findOne(filter)
    .populate('academicSessionRef', 'name startDate endDate isCurrent status')
    .populate('classRef', 'name numericLevel')
    .populate('sectionRef', 'name');
}

function summarizeAttendance(records) {
  const counts = { present: 0, absent: 0, late: 0, leave: 0 };
  records.forEach((r) => {
    if (counts[r.status] !== undefined) counts[r.status] += 1;
  });
  // Policy: approved leave excluded from eligible working days
  const eligibleDays = counts.present + counts.absent + counts.late;
  const attendedDays = counts.present + counts.late;
  const percentage = eligibleDays > 0 ? Number(((attendedDays / eligibleDays) * 100).toFixed(2)) : 0;

  return {
    totalRecords: records.length,
    presentDays: counts.present,
    absentDays: counts.absent,
    lateArrivals: counts.late,
    approvedLeaves: counts.leave,
    eligibleDays,
    attendancePercentage: percentage,
  };
}

async function getStudentAttendanceData(student, query = {}) {
  const filter = {
    schoolId: student.schoolId,
    studentId: student._id,
  };
  if (query.academicSessionId && isValidObjectId(query.academicSessionId)) {
    filter.academicSessionId = new mongoose.Types.ObjectId(query.academicSessionId);
  }
  if (query.startDate || query.endDate) {
    filter.date = {};
    if (query.startDate) {
      const s = new Date(query.startDate);
      if (!Number.isNaN(s.getTime())) filter.date.$gte = s;
    }
    if (query.endDate) {
      const e = new Date(query.endDate);
      if (!Number.isNaN(e.getTime())) {
        e.setUTCHours(23, 59, 59, 999);
        filter.date.$lte = e;
      }
    }
    if (!Object.keys(filter.date).length) delete filter.date;
  }

  const records = await StudentAttendance.find(filter)
    .populate('academicSessionId', 'name')
    .sort({ date: -1 })
    .limit(400);

  const summary = summarizeAttendance(records);

  // Monthly breakdown for Chart.js
  const monthlyMap = new Map();
  records.forEach((r) => {
    const d = new Date(r.date);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!monthlyMap.has(key)) monthlyMap.set(key, { month: key, present: 0, absent: 0, late: 0, leave: 0 });
    const entry = monthlyMap.get(key);
    if (entry[r.status] !== undefined) entry[r.status] += 1;
  });

  return {
    summary,
    monthly: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    records: records.map((r) => r.toJSON()),
  };
}

/**
 * Returns ONLY published examination results — never exposes draft/scheduled/completed-unpublished exams.
 */
async function getStudentPublishedResults(student) {
  const publishedExams = await Examination.find({
    schoolId: student.schoolId,
    status: 'published',
  })
    .populate('academicSessionId', 'name')
    .sort({ publishedAt: -1, startDate: -1 });

  if (!publishedExams.length) {
    return { examinations: [], results: [] };
  }

  const examIds = publishedExams.map((e) => e._id);
  const results = await ExamResult.find({
    schoolId: student.schoolId,
    studentId: student._id,
    examinationId: { $in: examIds },
  })
    .populate({
      path: 'examScheduleId',
      select: 'maximumMarks passingMarks examDate subjectId',
      populate: { path: 'subjectId', select: 'name code' },
    })
    .populate('examinationId', 'name examType publishedAt startDate endDate')
    .sort({ createdAt: 1 });

  // Group results per published examination
  const grouped = publishedExams.map((exam) => {
    const rows = results.filter((r) => String(r.examinationId._id) === String(exam._id));
    const totalObtained = roundMoney(rows.reduce((sum, r) => sum + (Number(r.totalMarks) || 0), 0));
    const totalMaximum = roundMoney(
      rows.reduce((sum, r) => sum + (Number(r.examScheduleId && r.examScheduleId.maximumMarks) || 0), 0)
    );
    const overallPercentage = totalMaximum > 0 ? Number(((totalObtained / totalMaximum) * 100).toFixed(2)) : 0;
    const anyFailedOrAbsent = rows.some((r) => r.resultStatus !== 'pass');
    const { grade } = resolveGrade(overallPercentage, []);

    return {
      examination: exam.toJSON(),
      subjects: rows.map((r) => ({
        id: r._id.toString(),
        subjectName: r.examScheduleId && r.examScheduleId.subjectId ? r.examScheduleId.subjectId.name : 'Subject',
        subjectCode: r.examScheduleId && r.examScheduleId.subjectId ? r.examScheduleId.subjectId.code : '',
        theoryMarks: r.theoryMarks,
        practicalMarks: r.practicalMarks,
        internalMarks: r.internalMarks,
        totalMarks: r.totalMarks,
        maximumMarks: r.examScheduleId ? r.examScheduleId.maximumMarks : 100,
        passingMarks: r.examScheduleId ? r.examScheduleId.passingMarks : 33,
        percentage: r.percentage,
        grade: r.grade,
        resultStatus: r.resultStatus,
        remarks: r.remarks || '',
      })),
      summary: {
        subjectCount: rows.length,
        totalObtained,
        totalMaximum,
        overallPercentage,
        overallGrade: rows.length ? grade : '—',
        overallStatus: rows.length === 0 ? 'NO RECORDS' : anyFailedOrAbsent ? 'FAIL' : 'PASS',
      },
    };
  }).filter((g) => g.subjects.length > 0);

  return {
    examinations: grouped,
    results: results.map((r) => r.toJSON()),
  };
}

async function buildStudentReportCard(student, examId) {
  if (!isValidObjectId(String(examId || ''))) return { error: 'Invalid examId.', status: 400 };
  const exam = await Examination.findOne({
    _id: examId,
    schoolId: student.schoolId,
    status: 'published', // Strictly published only
  }).populate('academicSessionId', 'name');

  if (!exam) {
    return { error: 'Published examination report card not found.', status: 404 };
  }

  const rows = await ExamResult.find({
    schoolId: student.schoolId,
    studentId: student._id,
    examinationId: exam._id,
  }).populate({
    path: 'examScheduleId',
    select: 'maximumMarks passingMarks examDate subjectId',
    populate: { path: 'subjectId', select: 'name code' },
  });

  if (!rows.length) {
    return { error: 'No published results recorded for this student in this examination.', status: 404 };
  }

  const subjects = rows.map((r) => ({
    subjectName: r.examScheduleId && r.examScheduleId.subjectId ? r.examScheduleId.subjectId.name : 'Subject',
    subjectCode: r.examScheduleId && r.examScheduleId.subjectId ? r.examScheduleId.subjectId.code : '',
    theoryMarks: r.theoryMarks,
    practicalMarks: r.practicalMarks,
    internalMarks: r.internalMarks,
    totalMarks: r.totalMarks,
    maximumMarks: r.examScheduleId ? r.examScheduleId.maximumMarks : 100,
    passingMarks: r.examScheduleId ? r.examScheduleId.passingMarks : 33,
    percentage: r.percentage,
    grade: r.grade,
    resultStatus: r.resultStatus,
    remarks: r.remarks || '',
  }));

  const totalObtained = roundMoney(subjects.reduce((s, r) => s + Number(r.totalMarks || 0), 0));
  const totalMaximum = roundMoney(subjects.reduce((s, r) => s + Number(r.maximumMarks || 0), 0));
  const overallPercentage = totalMaximum > 0 ? Number(((totalObtained / totalMaximum) * 100).toFixed(2)) : 0;
  const { grade } = resolveGrade(overallPercentage, []);
  const overallStatus = subjects.some((s) => s.resultStatus !== 'pass') ? 'FAIL' : 'PASS';

  return {
    report: {
      student: {
        id: student._id.toString(),
        fullName: [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' '),
        admissionNumber: student.admissionNumber,
        className: (student.classRef && student.classRef.name) || student.classId || '—',
        sectionName: (student.sectionRef && student.sectionRef.name) || student.sectionId || '—',
      },
      examination: {
        id: exam._id.toString(),
        name: exam.name,
        examType: exam.examType,
        sessionName: (exam.academicSessionId && exam.academicSessionId.name) || student.academicSession || '—',
        publishedAt: exam.publishedAt,
      },
      subjects,
      summary: {
        totalObtained,
        totalMaximum,
        overallPercentage,
        overallGrade: grade,
        overallStatus,
        teacherRemarks: subjects.map((s) => s.remarks).filter(Boolean).join(' • ') || 'Good effort. Keep progressing.',
      },
    },
  };
}

async function getStudentAssignmentsData(student) {
  if (!student.classRef) return { assignments: [], pendingCount: 0 };

  const filter = {
    schoolId: student.schoolId,
    classId: student.classRef._id || student.classRef,
    status: { $in: ['published', 'closed'] },
  };
  if (student.sectionRef) {
    filter.$or = [{ sectionId: null }, { sectionId: student.sectionRef._id || student.sectionRef }];
  }

  const assignments = await Assignment.find(filter)
    .populate('subjectId', 'name code')
    .populate('teacherId', 'firstName lastName')
    .sort({ dueDate: -1 });

  const subs = await AssignmentSubmission.find({
    schoolId: student.schoolId,
    studentId: student._id,
    assignmentId: { $in: assignments.map((a) => a._id) },
  });
  const subMap = new Map(subs.map((s) => [String(s.assignmentId), s.toJSON()]));

  const data = assignments.map((a) => {
    const json = a.toJSON();
    json.submission = subMap.get(String(a._id)) || null;
    json.submissionStatus = json.submission ? json.submission.status : 'Pending';
    return json;
  });

  const pendingCount = data.filter(
    (a) => a.status === 'published' && (a.submissionStatus === 'Pending' || a.submissionStatus === 'Returned for Correction')
  ).length;

  return { assignments: data, pendingCount };
}

async function getStudentFeesData(student) {
  const [invoices, payments, concessions] = await Promise.all([
    FeeInvoice.find({
      schoolId: student.schoolId,
      studentId: student._id,
      status: { $ne: 'Draft' },
    })
      .populate('academicSessionId', 'name')
      .sort({ dueDate: -1 }),
    FeePayment.find({
      schoolId: student.schoolId,
      studentId: student._id,
    })
      .populate('invoiceId', 'invoiceNumber billingPeriod')
      .sort({ paymentDate: -1 }),
    FeeConcession.find({
      schoolId: student.schoolId,
      studentId: student._id,
      status: 'approved',
    }).sort({ approvedAt: -1 }),
  ]);

  const activeInvoices = invoices.filter((i) => i.status !== 'Cancelled');
  const now = new Date();
  const totalFeeAmount = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0));
  const totalPaidAmount = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.amountPaid || 0), 0));
  const totalBalance = roundMoney(activeInvoices.reduce((s, i) => s + Number(i.balanceAmount || 0), 0));
  const overdueInvoices = activeInvoices.filter(
    (i) => i.balanceAmount > 0 && new Date(i.dueDate) < now
  );
  const overdueAmount = roundMoney(overdueInvoices.reduce((s, i) => s + Number(i.balanceAmount || 0), 0));

  return {
    summary: {
      totalInvoices: activeInvoices.length,
      totalFeeAmount,
      totalPaidAmount,
      outstandingBalance: totalBalance,
      overdueCount: overdueInvoices.length,
      overdueAmount,
      concessionTotal: roundMoney(concessions.reduce((s, c) => s + Number(c.approvedAmount || 0), 0)),
    },
    invoices: invoices.map((i) => i.toJSON()),
    payments: payments.map((p) => p.toJSON()),
    concessions: concessions.map((c) => c.toJSON()),
  };
}

async function getStudentTimetableData(student) {
  const periods = await Period.find({ schoolId: student.schoolId, status: 'active' }).sort({ periodNumber: 1 });
  if (!student.classRef || !student.sectionRef) {
    return { periods: periods.map((p) => p.toJSON()), entries: [] };
  }

  const filter = {
    schoolId: student.schoolId,
    classId: student.classRef._id || student.classRef,
    sectionId: student.sectionRef._id || student.sectionRef,
  };
  if (student.academicSessionRef) {
    filter.academicSessionId = student.academicSessionRef._id || student.academicSessionRef;
  }

  const entries = await Timetable.find(filter)
    .populate('periodId', 'name periodNumber startTime endTime isBreak workingDays')
    .populate('subjectId', 'name code')
    .populate('teacherId', 'firstName lastName');

  return {
    periods: periods.map((p) => p.toJSON()),
    entries: entries.map((e) => e.toJSON()),
  };
}

async function getStudentLibraryData(student) {
  const issues = await BookIssue.find({
    schoolId: student.schoolId,
    borrowerType: 'student',
    borrowerId: student._id,
  })
    .populate('bookId', 'title author isbn accessionNumber category shelfLocation')
    .sort({ issueDate: -1 });

  const now = new Date();
  const enriched = issues.map((doc) => {
    const json = doc.toJSON();
    if (doc.status !== 'returned') {
      const calc = computeLibraryFine({
        dueDate: doc.dueDate,
        asOfDate: now,
        dailyFineAmount: doc.dailyFineAmount,
        maxFineAmount: doc.maxFineAmount,
      });
      json.isOverdue = calc.overdueDays > 0;
      json.overdueDays = calc.overdueDays;
      if (!doc.fineWaived && calc.fineAmount > doc.fineAmount) {
        json.calculatedFine = calc.fineAmount;
        json.unpaidFine = Math.max(0, roundMoney(calc.fineAmount - (doc.finePaid || 0)));
      }
    }
    return json;
  });

  const currentlyIssued = enriched.filter((e) => e.status !== 'returned');
  const overdueBooks = currentlyIssued.filter((e) => e.isOverdue);
  const totalUnpaidFines = roundMoney(enriched.reduce((s, e) => s + Number(e.unpaidFine || 0), 0));

  return {
    summary: {
      totalBorrowed: enriched.length,
      currentlyIssuedCount: currentlyIssued.length,
      returnedCount: enriched.filter((e) => e.status === 'returned').length,
      overdueCount: overdueBooks.length,
      totalUnpaidFines,
    },
    issues: enriched,
  };
}

async function getPortalNotifications(user, limit = 25) {
  if (!user || !user.schoolId) return { notifications: [], unreadCount: 0 };
  const schoolObjId = normalizeSchoolId(user.schoolId);
  const filter = await buildUserVisibilityFilter(user, schoolObjId);

  const [allVisibleIds, items] = await Promise.all([
    Notification.find(filter).distinct('_id'),
    Notification.find(filter)
      .populate('createdBy', 'fullName role')
      .sort({ publishedAt: -1 })
      .limit(limit),
  ]);

  const reads = allVisibleIds.length
    ? await NotificationRead.find({
        schoolId: schoolObjId,
        userId: user._id,
        notificationId: { $in: allVisibleIds },
      }).select('notificationId readAt')
    : [];

  const readMap = new Map(reads.map((r) => [String(r.notificationId), r.readAt]));

  return {
    unreadCount: Math.max(0, allVisibleIds.length - reads.length),
    notifications: items.map((n) => {
      const json = n.toJSON();
      json.isRead = readMap.has(String(n._id));
      json.readAt = readMap.get(String(n._id)) || null;
      return json;
    }),
  };
}

async function getUpcomingExaminationsForStudent(student) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const filter = {
    schoolId: student.schoolId,
    examDate: { $gte: today },
  };
  if (student.classRef) filter.classId = student.classRef._id || student.classRef;

  const schedules = await ExamSchedule.find(filter)
    .populate('examinationId', 'name examType status')
    .populate('subjectId', 'name code')
    .sort({ examDate: 1 })
    .limit(8);

  return schedules
    .filter((s) => s.examinationId && ['scheduled', 'ongoing'].includes(s.examinationId.status))
    .map((s) => s.toJSON());
}

async function getStudentDashboardBundle(student, user) {
  const [att, resData, assignData, feeData, libData, notifData, upcomingExams] = await Promise.all([
    getStudentAttendanceData(student),
    getStudentPublishedResults(student),
    getStudentAssignmentsData(student),
    getStudentFeesData(student),
    getStudentLibraryData(student),
    getPortalNotifications(user, 6),
    getUpcomingExaminationsForStudent(student),
  ]);

  return {
    profile: student.toSafeObject(),
    attendance: {
      summary: att.summary,
      monthly: att.monthly.slice(-6),
    },
    examinations: {
      publishedCount: resData.examinations.length,
      recentResults: resData.examinations.slice(0, 3),
      upcoming: upcomingExams,
    },
    assignments: {
      pendingCount: assignData.pendingCount,
      upcoming: assignData.assignments.slice(0, 5),
    },
    fees: feeData.summary,
    upcomingFeeDue: feeData.invoices
      .filter((i) => i.status !== 'Cancelled' && i.balanceAmount > 0)
      .slice(0, 5),
    library: libData.summary,
    issuedBooks: libData.issues.filter((i) => i.status !== 'returned').slice(0, 5),
    notifications: {
      unreadCount: notifData.unreadCount,
      recent: notifData.notifications,
    },
  };
}

module.exports = {
  resolveAuthenticatedStudent,
  getLinkedChildrenForParent,
  verifyParentOwnsStudent,
  summarizeAttendance,
  getStudentAttendanceData,
  getStudentPublishedResults,
  buildStudentReportCard,
  getStudentAssignmentsData,
  getStudentFeesData,
  getStudentTimetableData,
  getStudentLibraryData,
  getPortalNotifications,
  getUpcomingExaminationsForStudent,
  getStudentDashboardBundle,
};
