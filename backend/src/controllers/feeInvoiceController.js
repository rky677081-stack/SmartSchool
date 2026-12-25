const FeeInvoice = require('../models/FeeInvoice');
const StudentFeeAssignment = require('../models/StudentFeeAssignment');
const FeeStructure = require('../models/FeeStructure');
const FeeConcession = require('../models/FeeConcession');
const Student = require('../models/Student');
const { ROLES } = require('../constants/roles');
const { isValidObjectId, escapeRegex, getPagination, paginationMeta, handleMongooseError } = require('../utils/schoolScope');
const { resolveFeeSchoolId, getAuthorizedStudentIdsForPortalUser } = require('../utils/feeScope');
const { roundMoney, generateInvoiceNumber, calculateLateFee, computeInvoiceTotals } = require('../utils/feeUtils');

async function computeApprovedConcessionTotal(schoolId, studentId, subtotal, items) {
  const concessions = await FeeConcession.find({
    schoolId,
    studentId,
    status: 'approved',
    invoiceId: null,
  });

  if (!concessions.length) return 0;

  let total = 0;
  for (const c of concessions) {
    if (c.approvedAmount > 0) {
      total += c.approvedAmount;
      continue;
    }
    const base = c.feeCategoryId
      ? items
          .filter((i) => i.categoryId && i.categoryId.toString() === c.feeCategoryId.toString())
          .reduce((acc, i) => acc + i.amount, 0)
      : subtotal;
    total += c.concessionType === 'percentage' ? (base * c.requestedValue) / 100 : c.requestedValue;
  }

  return Math.min(roundMoney(subtotal), roundMoney(total));
}

async function createInvoiceFromAssignment({ assignment, billingPeriod, dueDateOverride, schoolId, userId }) {
  const existing = await FeeInvoice.findOne({
    schoolId,
    feeAssignmentId: assignment._id,
    billingPeriod,
  }).select('_id');
  if (existing) {
    return { skipped: true, reason: `Invoice already exists for period "${billingPeriod}".` };
  }

  const structure = await FeeStructure.findOne({ _id: assignment.feeStructureId, schoolId });
  if (!structure) {
    return { skipped: true, reason: 'Fee structure not found.' };
  }

  const items = structure.feeItems.map((fi) => ({
    categoryId: fi.categoryId,
    categoryName: fi.categoryName || 'Fee',
    amount: roundMoney(fi.amount),
    frequency: fi.frequency,
    description: fi.description || '',
  }));

  const subtotal = roundMoney(items.reduce((acc, i) => acc + i.amount, 0));
  const concessionAmount = await computeApprovedConcessionTotal(schoolId, assignment.studentId, subtotal, items);
  const dueDate = dueDateOverride ? new Date(dueDateOverride) : structure.dueDate;
  const totals = computeInvoiceTotals({
    subtotal,
    concessionAmount,
    lateFeeAmount: 0,
    amountPaid: 0,
    dueDate,
    currentStatus: 'Unpaid',
  });

  const invoice = await FeeInvoice.create({
    invoiceNumber: generateInvoiceNumber(),
    studentId: assignment.studentId,
    feeAssignmentId: assignment._id,
    academicSessionId: assignment.academicSessionId,
    classId: structure.classId,
    sectionId: structure.sectionId,
    billingPeriod,
    items,
    subtotal: totals.subtotal,
    concessionAmount: totals.concessionAmount,
    lateFeeAmount: 0,
    totalAmount: totals.totalAmount,
    amountPaid: 0,
    balanceAmount: totals.balanceAmount,
    issueDate: new Date(),
    dueDate,
    status: totals.status,
    schoolId,
    createdBy: userId,
    auditHistory: [
      {
        action: 'Invoice Generated',
        details: `Subtotal ${totals.subtotal}, Concession ${totals.concessionAmount}, Total ${totals.totalAmount}`,
        performedBy: userId,
      },
    ],
  });

  return { skipped: false, invoice };
}

async function generateInvoice(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { feeAssignmentId, billingPeriod, dueDate } = req.body || {};
    if (!isValidObjectId(feeAssignmentId) || !billingPeriod || !String(billingPeriod).trim()) {
      return res.status(400).json({ success: false, message: 'Valid feeAssignmentId and billingPeriod are required.' });
    }

    const assignment = await StudentFeeAssignment.findOne({ _id: feeAssignmentId, schoolId, status: 'active' });
    if (!assignment) return res.status(404).json({ success: false, message: 'Active fee assignment not found.' });

    const result = await createInvoiceFromAssignment({
      assignment,
      billingPeriod: String(billingPeriod).trim(),
      dueDateOverride: dueDate,
      schoolId,
      userId: req.user._id,
    });

    if (result.skipped) {
      return res.status(409).json({ success: false, message: result.reason });
    }

    return res.status(201).json({ success: true, message: 'Invoice generated successfully.', invoice: result.invoice });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Duplicate invoice for this assignment and billing period.');
    if (handled) return handled;
    return next(err);
  }
}

async function generateInvoicesBulk(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { feeStructureId, billingPeriod, dueDate } = req.body || {};
    if (!isValidObjectId(feeStructureId) || !billingPeriod || !String(billingPeriod).trim()) {
      return res.status(400).json({ success: false, message: 'Valid feeStructureId and billingPeriod are required.' });
    }

    const assignments = await StudentFeeAssignment.find({ schoolId, feeStructureId, status: 'active' });
    if (!assignments.length) {
      return res.status(404).json({ success: false, message: 'No active student assignments found for this structure.' });
    }

    let generatedCount = 0;
    let skippedCount = 0;
    for (const assignment of assignments) {
      const out = await createInvoiceFromAssignment({
        assignment,
        billingPeriod: String(billingPeriod).trim(),
        dueDateOverride: dueDate,
        schoolId,
        userId: req.user._id,
      });
      if (out.skipped) skippedCount += 1;
      else generatedCount += 1;
    }

    return res.status(201).json({
      success: true,
      message: `Generated ${generatedCount} invoice(s). Skipped ${skippedCount} duplicate(s).`,
      generatedCount,
      skippedCount,
    });
  } catch (err) {
    return next(err);
  }
}

async function getInvoices(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req, { allowStudentParent: true });
    if (error) return res.status(status).json({ success: false, message: error });

    const filter = { schoolId };
    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const allowedIds = await getAuthorizedStudentIdsForPortalUser(req.user, schoolId);
      filter.studentId = { $in: allowedIds };
    } else if (req.query.studentId && isValidObjectId(req.query.studentId)) {
      filter.studentId = req.query.studentId;
    }

    if (req.query.status && FeeInvoice.STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (req.query.classId && isValidObjectId(req.query.classId)) filter.classId = req.query.classId;
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) filter.academicSessionId = req.query.academicSessionId;
    if (req.query.q && String(req.query.q).trim()) {
      const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
      filter.$or = [{ invoiceNumber: rx }, { billingPeriod: rx }];
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, invoices] = await Promise.all([
      FeeInvoice.countDocuments(filter),
      FeeInvoice.find(filter)
        .populate('studentId', 'firstName lastName admissionNumber classId sectionId')
        .populate('classId', 'name')
        .populate('sectionId', 'name')
        .populate('academicSessionId', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({ success: true, invoices, pagination: paginationMeta(total, page, limit, invoices.length) });
  } catch (err) {
    return next(err);
  }
}

async function getInvoiceById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid invoice ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req, { allowStudentParent: true });
    if (error) return res.status(status).json({ success: false, message: error });

    const invoice = await FeeInvoice.findOne({ _id: req.params.id, schoolId })
      .populate('studentId', 'firstName lastName admissionNumber classId sectionId userId linkedParentIds')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('academicSessionId', 'name')
      .populate('auditHistory.performedBy', 'fullName');
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found.' });

    if (req.user.role === ROLES.STUDENT && (!invoice.studentId.userId || invoice.studentId.userId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (req.user.role === ROLES.PARENT && !(invoice.studentId.linkedParentIds || []).some((p) => p.toString() === req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    return res.status(200).json({ success: true, invoice });
  } catch (err) {
    return next(err);
  }
}

async function getInvoicesByStudent(req, res, next) {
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

    const invoices = await FeeInvoice.find({ schoolId, studentId: student._id })
      .populate('classId', 'name')
      .populate('academicSessionId', 'name')
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, student: student.toSafeObject(), invoices });
  } catch (err) {
    return next(err);
  }
}

async function cancelInvoice(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid invoice ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const invoice = await FeeInvoice.findOne({ _id: req.params.id, schoolId });
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found.' });
    if (invoice.status === 'Cancelled') return res.status(400).json({ success: false, message: 'Invoice is already cancelled.' });
    if (invoice.amountPaid > 0) {
      return res.status(400).json({ success: false, message: 'Cannot cancel an invoice with recorded payments. Reverse payments first.' });
    }

    const reason = (req.body && req.body.reason ? String(req.body.reason).trim() : '') || 'Cancelled by administrator';
    invoice.status = 'Cancelled';
    invoice.balanceAmount = 0;
    invoice.cancellationReason = reason;
    invoice.cancelledBy = req.user._id;
    invoice.cancelledAt = new Date();
    invoice.auditHistory.push({ action: 'Cancelled', details: reason, performedBy: req.user._id });
    await invoice.save();

    return res.status(200).json({ success: true, message: 'Invoice cancelled (preserved in history).', invoice });
  } catch (err) {
    return next(err);
  }
}

async function applyLateFee(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid invoice ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const invoice = await FeeInvoice.findOne({ _id: req.params.id, schoolId });
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found.' });
    if (invoice.status === 'Paid' || invoice.status === 'Cancelled') {
      return res.status(400).json({ success: false, message: `Late fee cannot be applied to a ${invoice.status} invoice.` });
    }
    if (invoice.lateFeeAppliedAt && !invoice.lateFeeWaived) {
      return res.status(409).json({ success: false, message: 'Late fee has already been applied to this invoice.' });
    }

    const assignment = await StudentFeeAssignment.findById(invoice.feeAssignmentId);
    const structure = assignment ? await FeeStructure.findById(assignment.feeStructureId) : null;
    if (!structure || !structure.lateFeeSettings || !structure.lateFeeSettings.enabled) {
      return res.status(400).json({ success: false, message: 'Late fee settings are not enabled on this fee structure.' });
    }

    const calc = calculateLateFee({
      dueDate: invoice.dueDate,
      subtotal: invoice.subtotal,
      lateFeeSettings: structure.lateFeeSettings,
    });

    if (calc.lateFeeAmount <= 0) {
      return res.status(400).json({ success: false, message: calc.breakdown });
    }

    const totals = computeInvoiceTotals({
      subtotal: invoice.subtotal,
      concessionAmount: invoice.concessionAmount,
      lateFeeAmount: calc.lateFeeAmount,
      amountPaid: invoice.amountPaid,
      dueDate: invoice.dueDate,
      currentStatus: invoice.status,
    });

    invoice.lateFeeAmount = totals.lateFeeAmount;
    invoice.lateFeeBreakdown = calc.breakdown;
    invoice.lateFeeAppliedAt = new Date();
    invoice.lateFeeWaived = false;
    invoice.totalAmount = totals.totalAmount;
    invoice.balanceAmount = totals.balanceAmount;
    invoice.status = totals.status;
    invoice.auditHistory.push({ action: 'Late Fee Applied', details: calc.breakdown, performedBy: req.user._id });
    await invoice.save();

    return res.status(200).json({ success: true, message: `Late fee of ${calc.lateFeeAmount} applied.`, invoice });
  } catch (err) {
    return next(err);
  }
}

async function waiveLateFee(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid invoice ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const reason = req.body && req.body.reason ? String(req.body.reason).trim() : '';
    if (!reason || reason.length < 3) {
      return res.status(400).json({ success: false, message: 'A waiver reason (min 3 characters) is required.' });
    }

    const invoice = await FeeInvoice.findOne({ _id: req.params.id, schoolId });
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found.' });
    if (invoice.lateFeeAmount <= 0) {
      return res.status(400).json({ success: false, message: 'No late fee is currently applied to this invoice.' });
    }

    const waivedAmt = invoice.lateFeeAmount;
    const totals = computeInvoiceTotals({
      subtotal: invoice.subtotal,
      concessionAmount: invoice.concessionAmount,
      lateFeeAmount: 0,
      amountPaid: invoice.amountPaid,
      dueDate: invoice.dueDate,
      currentStatus: invoice.status,
    });

    invoice.lateFeeAmount = 0;
    invoice.lateFeeWaived = true;
    invoice.lateFeeWaivedReason = reason;
    invoice.lateFeeWaivedBy = req.user._id;
    invoice.totalAmount = totals.totalAmount;
    invoice.balanceAmount = totals.balanceAmount;
    invoice.status = totals.status;
    invoice.auditHistory.push({ action: 'Late Fee Waived', details: `Waived ${waivedAmt}: ${reason}`, performedBy: req.user._id });
    await invoice.save();

    return res.status(200).json({ success: true, message: `Late fee of ${waivedAmt} waived.`, invoice });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  generateInvoice,
  generateInvoicesBulk,
  getInvoices,
  getInvoiceById,
  getInvoicesByStudent,
  cancelInvoice,
  applyLateFee,
  waiveLateFee,
};
