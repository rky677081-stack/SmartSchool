const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const StudentAttendance = require('../models/StudentAttendance');
const FeeInvoice = require('../models/FeeInvoice');
const FeePayment = require('../models/FeePayment');
const RegistrationRequest = require('../models/RegistrationRequest');
const LeaveRequest = require('../models/LeaveRequest');
const Examination = require('../models/Examination');
const { buildSchoolFilter } = require('../utils/schoolScope');
const { roundMoney } = require('../utils/feeUtils');

function toUtcDateKey(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * GET /api/dashboard
 * Real-time summary metrics, pending actions, and chart series for SUPER_ADMIN and SCHOOL_ADMIN.
 * - SCHOOL_ADMIN is strictly locked to req.user.schoolId (query params ignored).
 * - SUPER_ADMIN may pass a valid 7-character ?schoolId=CODE (invalid values return 400).
 * Never returns sample/placeholder numbers.
 */
async function getAdminDashboard(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) {
      return res.status(scopeStatus || 400).json({ success: false, message: error });
    }

    const schoolMatch = filter.schoolId ? { schoolId: filter.schoolId } : {};

    // Today UTC date range + last 7 days inclusive UTC range
    const now = new Date();
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const todayEnd = new Date(todayStart);
    todayEnd.setUTCDate(todayEnd.getUTCDate() + 1);

    const sevenDaysStart = new Date(todayStart);
    sevenDaysStart.setUTCDate(sevenDaysStart.getUTCDate() - 6);

    const [
      studentAgg,
      teacherAgg,
      todayAttendanceAgg,
      last7DaysAgg,
      invoiceAgg,
      feesByMonthAgg,
      pendingRegCount,
      overdueInvoiceCount,
      pendingLeaveCount,
      studentsByClassAgg,
      recentAdmissions,
      upcomingExams,
    ] = await Promise.all([
      Student.aggregate([
        { $match: { ...schoolMatch, isDeleted: false } },
        {
          $group: {
            _id: null,
            totalStudents: { $sum: 1 },
            activeStudents: { $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] } },
          },
        },
      ]),
      Teacher.aggregate([
        { $match: { ...schoolMatch, status: { $ne: 'Archived' } } },
        {
          $group: {
            _id: null,
            totalTeachers: { $sum: 1 },
            activeTeachers: { $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] } },
          },
        },
      ]),
      StudentAttendance.aggregate([
        {
          $match: {
            ...schoolMatch,
            date: { $gte: todayStart, $lt: todayEnd },
          },
        },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      StudentAttendance.aggregate([
        {
          $match: {
            ...schoolMatch,
            date: { $gte: sevenDaysStart, $lt: todayEnd },
          },
        },
        {
          $group: {
            _id: {
              date: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
              status: '$status',
            },
            count: { $sum: 1 },
          },
        },
      ]),
      FeeInvoice.aggregate([
        { $match: { ...schoolMatch, status: { $ne: 'Cancelled' } } },
        {
          $group: {
            _id: null,
            totalInvoices: { $sum: 1 },
            totalBilled: { $sum: '$totalAmount' },
            totalCollected: { $sum: '$amountPaid' },
            totalOutstanding: { $sum: '$balanceAmount' },
            overdueAmount: {
              $sum: { $cond: [{ $eq: ['$status', 'Overdue'] }, '$balanceAmount', 0] },
            },
            paidCount: { $sum: { $cond: [{ $eq: ['$status', 'Paid'] }, 1, 0] } },
            partialCount: { $sum: { $cond: [{ $eq: ['$status', 'Partially Paid'] }, 1, 0] } },
          },
        },
      ]),
      FeePayment.aggregate([
        { $match: { ...schoolMatch, paymentStatus: { $ne: 'Reversed' } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$paymentDate' } },
            amount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 12 },
        { $sort: { _id: 1 } },
        {
          $project: {
            _id: 0,
            month: '$_id',
            amount: { $round: ['$amount', 2] },
            count: 1,
          },
        },
      ]),
      RegistrationRequest.countDocuments({ ...schoolMatch, status: 'PENDING' }),
      FeeInvoice.countDocuments({ ...schoolMatch, status: 'Overdue' }),
      LeaveRequest.countDocuments({ ...schoolMatch, status: 'pending' }),
      Student.aggregate([
        { $match: { ...schoolMatch, isDeleted: false } },
        { $group: { _id: '$classId', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, className: { $ifNull: ['$_id', 'Unassigned'] }, count: 1 } },
      ]),
      Student.find({ ...schoolMatch, isDeleted: false })
        .select('firstName middleName lastName admissionNumber classId sectionId admissionDate status createdAt')
        .sort({ admissionDate: -1, createdAt: -1 })
        .limit(5),
      Examination.find({ ...schoolMatch })
        .select('name examType startDate endDate status')
        .sort({ startDate: 1 })
        .limit(20),
    ]);

    const studentTotals = studentAgg[0] || { totalStudents: 0, activeStudents: 0 };
    const teacherTotals = teacherAgg[0] || { totalTeachers: 0, activeTeachers: 0 };
    const invoiceTotals = invoiceAgg[0] || {
      totalInvoices: 0,
      totalBilled: 0,
      totalCollected: 0,
      totalOutstanding: 0,
      overdueAmount: 0,
      paidCount: 0,
      partialCount: 0,
    };

    const todayMap = { present: 0, absent: 0, late: 0, leave: 0 };
    todayAttendanceAgg.forEach((row) => {
      if (Object.prototype.hasOwnProperty.call(todayMap, row._id)) {
        todayMap[row._id] = row.count;
      }
    });
    const todayTotal = todayMap.present + todayMap.absent + todayMap.late + todayMap.leave;
    const todayEligible = todayMap.present + todayMap.absent + todayMap.late;
    const todayPct = todayEligible > 0
      ? Math.round(((todayMap.present + todayMap.late) / todayEligible) * 1000) / 10
      : 0;

    // Build exact 7-day timeline using real database counts (zeros where unrecorded)
    const dailyLookup = new Map();
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(sevenDaysStart);
      d.setUTCDate(sevenDaysStart.getUTCDate() + i);
      const key = toUtcDateKey(d);
      dailyLookup.set(key, { date: key, present: 0, absent: 0, late: 0, leave: 0 });
    }
    last7DaysAgg.forEach((row) => {
      const entry = dailyLookup.get(row._id.date);
      if (entry && Object.prototype.hasOwnProperty.call(entry, row._id.status)) {
        entry[row._id.status] = row.count;
      }
    });

    return res.status(200).json({
      success: true,
      scope: {
        schoolId: filter.schoolId || null,
        isSystemWide: !filter.schoolId,
      },
      summary: {
        totalStudents: studentTotals.totalStudents,
        activeStudents: studentTotals.activeStudents,
        totalTeachers: teacherTotals.totalTeachers,
        activeTeachers: teacherTotals.activeTeachers,
        todayAttendance: {
          date: toUtcDateKey(todayStart),
          totalRecords: todayTotal,
          present: todayMap.present,
          absent: todayMap.absent,
          late: todayMap.late,
          leave: todayMap.leave,
          attendancePercentage: todayPct,
        },
        feesCollected: roundMoney(invoiceTotals.totalCollected),
        totalBilled: roundMoney(invoiceTotals.totalBilled),
        totalOutstanding: roundMoney(invoiceTotals.totalOutstanding),
        overdueAmount: roundMoney(invoiceTotals.overdueAmount),
        paidInvoices: invoiceTotals.paidCount,
        partiallyPaidInvoices: invoiceTotals.partialCount,
        totalInvoices: invoiceTotals.totalInvoices,
      },
      pendingActions: {
        registrationRequests: pendingRegCount,
        overdueInvoices: overdueInvoiceCount,
        overdueAmount: roundMoney(invoiceTotals.overdueAmount),
        pendingLeaves: pendingLeaveCount,
      },
      charts: {
        feesByMonth: feesByMonthAgg,
        attendanceLast7Days: Array.from(dailyLookup.values()),
      },
      studentsByClass: studentsByClassAgg,
      recentAdmissions: recentAdmissions.map((s) => ({
        id: s._id.toString(),
        fullName: [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' '),
        admissionNumber: s.admissionNumber,
        classId: s.classId,
        sectionId: s.sectionId,
        admissionDate: s.admissionDate,
        status: s.status,
      })),
      upcomingExams: upcomingExams.map((e) => ({
        id: e._id.toString(),
        name: e.name,
        examType: e.examType,
        startDate: e.startDate,
        endDate: e.endDate,
        status: e.status,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAdminDashboard,
};
