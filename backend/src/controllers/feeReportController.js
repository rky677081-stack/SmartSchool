const FeeInvoice = require('../models/FeeInvoice');
const FeePayment = require('../models/FeePayment');
const FeeConcession = require('../models/FeeConcession');
const StudentFeeAssignment = require('../models/StudentFeeAssignment');
const Student = require('../models/Student');
const { ROLES } = require('../constants/roles');
const { isValidObjectId } = require('../utils/schoolScope');
const { resolveFeeSchoolId } = require('../utils/feeScope');
const { roundMoney, toCsv } = require('../utils/feeUtils');

async function getFeesDashboard(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const invMatch = { schoolId, status: { $ne: 'Cancelled' } };
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      invMatch.academicSessionId = req.query.academicSessionId;
    }

    const [
      totalAssignments,
      invoiceAgg,
      monthlyPayments,
      recentPayments,
      upcomingDue,
    ] = await Promise.all([
      StudentFeeAssignment.countDocuments({ schoolId, status: 'active' }),
      FeeInvoice.aggregate([
        { $match: invMatch },
        {
          $group: {
            _id: null,
            totalInvoices: { $sum: 1 },
            totalBilled: { $sum: '$totalAmount' },
            totalCollected: { $sum: '$amountPaid' },
            totalOutstanding: { $sum: '$balanceAmount' },
            overdueAmount: { $sum: { $cond: [{ $eq: ['$status', 'Overdue'] }, '$balanceAmount', 0] } },
            partiallyPaidCount: { $sum: { $cond: [{ $eq: ['$status', 'Partially Paid'] }, 1, 0] } },
            paidCount: { $sum: { $cond: [{ $eq: ['$status', 'Paid'] }, 1, 0] } },
            totalConcessions: { $sum: '$concessionAmount' },
            totalLateFees: { $sum: '$lateFeeAmount' },
          },
        },
      ]),
      FeePayment.aggregate([
        { $match: { schoolId, paymentStatus: { $ne: 'Reversed' } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$paymentDate' } },
            amount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 12 },
        { $project: { _id: 0, month: '$_id', amount: { $round: ['$amount', 2] }, count: 1 } },
      ]),
      FeePayment.find({ schoolId, paymentStatus: { $ne: 'Reversed' } })
        .populate('studentId', 'firstName lastName admissionNumber')
        .populate('invoiceId', 'invoiceNumber')
        .sort({ paymentDate: -1 })
        .limit(6),
      FeeInvoice.find({ schoolId, status: { $in: ['Unpaid', 'Partially Paid', 'Overdue'] } })
        .populate('studentId', 'firstName lastName admissionNumber')
        .sort({ dueDate: 1 })
        .limit(6),
    ]);

    const summary = invoiceAgg[0] || {
      totalInvoices: 0,
      totalBilled: 0,
      totalCollected: 0,
      totalOutstanding: 0,
      overdueAmount: 0,
      partiallyPaidCount: 0,
      paidCount: 0,
      totalConcessions: 0,
      totalLateFees: 0,
    };

    return res.status(200).json({
      success: true,
      dashboard: {
        totalFeesAssigned: totalAssignments,
        totalInvoicesGenerated: summary.totalInvoices,
        totalBilledAmount: roundMoney(summary.totalBilled),
        totalAmountCollected: roundMoney(summary.totalCollected),
        totalOutstandingAmount: roundMoney(summary.totalOutstanding),
        overdueAmount: roundMoney(summary.overdueAmount),
        partiallyPaidInvoices: summary.partiallyPaidCount,
        fullyPaidInvoices: summary.paidCount,
        totalConcessions: roundMoney(summary.totalConcessions),
        totalLateFees: roundMoney(summary.totalLateFees),
        monthlyCollection: monthlyPayments,
        recentPayments,
        upcomingDue,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getCollectionReport(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const match = { schoolId, paymentStatus: { $ne: 'Reversed' } };
    if (req.query.paymentMethod && FeePayment.CONSTANTS.PAYMENT_METHODS.includes(req.query.paymentMethod)) {
      match.paymentMethod = req.query.paymentMethod;
    }
    if (req.query.startDate || req.query.endDate) {
      match.paymentDate = {};
      if (req.query.startDate) match.paymentDate.$gte = new Date(req.query.startDate);
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        end.setUTCHours(23, 59, 59, 999);
        match.paymentDate.$lte = end;
      }
    }

    const payments = await FeePayment.find(match)
      .populate('studentId', 'firstName lastName admissionNumber classId sectionId')
      .populate('invoiceId', 'invoiceNumber billingPeriod')
      .sort({ paymentDate: -1 })
      .limit(500);

    const totalCollected = roundMoney(payments.reduce((acc, p) => acc + p.amount, 0));

    if (req.query.format === 'csv') {
      const csv = toCsv(
        [
          { key: 'receiptNumber', label: 'Receipt #' },
          { key: 'date', label: 'Date' },
          { key: 'student', label: 'Student' },
          { key: 'admissionNumber', label: 'Admission #' },
          { key: 'invoiceNumber', label: 'Invoice #' },
          { key: 'paymentMethod', label: 'Method' },
          { key: 'amount', label: 'Amount' },
          { key: 'paymentStatus', label: 'Status' },
        ],
        payments.map((p) => ({
          receiptNumber: p.receiptNumber,
          date: new Date(p.paymentDate).toISOString().split('T')[0],
          student: p.studentId ? `${p.studentId.firstName} ${p.studentId.lastName}` : '',
          admissionNumber: (p.studentId && p.studentId.admissionNumber) || '',
          invoiceNumber: (p.invoiceId && p.invoiceId.invoiceNumber) || '',
          paymentMethod: p.paymentMethod,
          amount: p.amount,
          paymentStatus: p.paymentStatus,
        }))
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="SmartSchool_FeeCollection.csv"');
      return res.send(csv);
    }

    return res.status(200).json({ success: true, totalCollected, count: payments.length, payments });
  } catch (err) {
    return next(err);
  }
}

async function getOutstandingReport(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const filter = { schoolId, balanceAmount: { $gt: 0 }, status: { $in: ['Unpaid', 'Partially Paid', 'Overdue'] } };
    if (req.query.classId && isValidObjectId(req.query.classId)) filter.classId = req.query.classId;

    const invoices = await FeeInvoice.find(filter)
      .populate('studentId', 'firstName lastName admissionNumber parentPhone')
      .populate('classId', 'name')
      .sort({ dueDate: 1 })
      .limit(500);

    const totalOutstanding = roundMoney(invoices.reduce((acc, i) => acc + i.balanceAmount, 0));

    if (req.query.format === 'csv') {
      const csv = toCsv(
        [
          { key: 'invoiceNumber', label: 'Invoice #' },
          { key: 'student', label: 'Student' },
          { key: 'class', label: 'Class' },
          { key: 'dueDate', label: 'Due Date' },
          { key: 'totalAmount', label: 'Total' },
          { key: 'amountPaid', label: 'Paid' },
          { key: 'balanceAmount', label: 'Balance' },
          { key: 'status', label: 'Status' },
        ],
        invoices.map((i) => ({
          invoiceNumber: i.invoiceNumber,
          student: i.studentId ? `${i.studentId.firstName} ${i.studentId.lastName}` : '',
          class: (i.classId && i.classId.name) || '',
          dueDate: new Date(i.dueDate).toISOString().split('T')[0],
          totalAmount: i.totalAmount,
          amountPaid: i.amountPaid,
          balanceAmount: i.balanceAmount,
          status: i.status,
        }))
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="SmartSchool_OutstandingFees.csv"');
      return res.send(csv);
    }

    return res.status(200).json({ success: true, totalOutstanding, count: invoices.length, invoices });
  } catch (err) {
    return next(err);
  }
}

async function getOverdueReport(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const today = new Date();
    const filter = {
      schoolId,
      balanceAmount: { $gt: 0 },
      status: { $nin: ['Cancelled', 'Paid'] },
      dueDate: { $lt: today },
    };
    const invoices = await FeeInvoice.find(filter)
      .populate('studentId', 'firstName lastName admissionNumber parentPhone')
      .populate('classId', 'name')
      .sort({ dueDate: 1 })
      .limit(500);

    const totalOverdue = roundMoney(invoices.reduce((acc, i) => acc + i.balanceAmount, 0));
    return res.status(200).json({ success: true, totalOverdue, count: invoices.length, invoices });
  } catch (err) {
    return next(err);
  }
}

async function getStudentFeeReport(req, res, next) {
  try {
    if (!isValidObjectId(req.params.studentId)) return res.status(400).json({ success: false, message: 'Invalid studentId.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req, { allowStudentParent: true });
    if (error) return res.status(status).json({ success: false, message: error });

    const student = await Student.findOne({ _id: req.params.studentId, schoolId, isDeleted: false });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found.' });

    if (req.user.role === ROLES.STUDENT && (!student.userId || student.userId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (req.user.role === ROLES.PARENT && !(student.linkedParentIds || []).some((p) => p.toString() === req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const [invoices, payments, concessions] = await Promise.all([
      FeeInvoice.find({ schoolId, studentId: student._id }).sort({ createdAt: -1 }),
      FeePayment.find({ schoolId, studentId: student._id }).sort({ paymentDate: -1 }),
      FeeConcession.find({ schoolId, studentId: student._id }).sort({ createdAt: -1 }),
    ]);

    return res.status(200).json({
      success: true,
      student: student.toSafeObject(),
      summary: {
        totalBilled: roundMoney(invoices.filter((i) => i.status !== 'Cancelled').reduce((a, i) => a + i.totalAmount, 0)),
        totalPaid: roundMoney(payments.filter((p) => p.paymentStatus !== 'Reversed').reduce((a, p) => a + p.amount, 0)),
        totalBalance: roundMoney(invoices.filter((i) => i.status !== 'Cancelled').reduce((a, i) => a + i.balanceAmount, 0)),
      },
      invoices,
      payments,
      concessions,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getFeesDashboard,
  getCollectionReport,
  getOutstandingReport,
  getOverdueReport,
  getStudentFeeReport,
};
