const FeeConcession = require('../models/FeeConcession');
const FeeInvoice = require('../models/FeeInvoice');
const Student = require('../models/Student');
const { isValidObjectId, getPagination, paginationMeta, handleMongooseError } = require('../utils/schoolScope');
const { resolveFeeSchoolId } = require('../utils/feeScope');
const { roundMoney, computeInvoiceTotals } = require('../utils/feeUtils');

async function createConcession(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { studentId, invoiceId = null, feeCategoryId = null, concessionType, requestedValue, reason } = req.body || {};
    if (!isValidObjectId(studentId)) return res.status(400).json({ success: false, message: 'Valid studentId is required.' });

    const student = await Student.findOne({ _id: studentId, schoolId, isDeleted: false });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found in this school.' });

    if (invoiceId && !isValidObjectId(invoiceId)) return res.status(400).json({ success: false, message: 'Invalid invoiceId.' });
    if (invoiceId) {
      const inv = await FeeInvoice.findOne({ _id: invoiceId, schoolId, studentId: student._id });
      if (!inv) return res.status(404).json({ success: false, message: 'Invoice not found for this student.' });
    }

    const concession = await FeeConcession.create({
      studentId: student._id,
      invoiceId: invoiceId || null,
      feeCategoryId: feeCategoryId && isValidObjectId(feeCategoryId) ? feeCategoryId : null,
      concessionType,
      requestedValue: roundMoney(requestedValue),
      reason,
      status: 'pending',
      requestedBy: req.user._id,
      schoolId,
      history: [{ status: 'pending', remarks: reason, performedBy: req.user._id }],
    });

    return res.status(201).json({ success: true, message: 'Concession request created.', concession });
  } catch (err) {
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return next(err);
  }
}

async function getConcessions(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const filter = { schoolId };
    if (req.query.status && FeeConcession.CONSTANTS.CONCESSION_STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (req.query.studentId && isValidObjectId(req.query.studentId)) filter.studentId = req.query.studentId;

    const { page, limit, skip } = getPagination(req.query);
    const [total, concessions] = await Promise.all([
      FeeConcession.countDocuments(filter),
      FeeConcession.find(filter)
        .populate('studentId', 'firstName lastName admissionNumber classId sectionId')
        .populate('invoiceId', 'invoiceNumber subtotal totalAmount')
        .populate('feeCategoryId', 'name')
        .populate('approvedBy', 'fullName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({ success: true, concessions, pagination: paginationMeta(total, page, limit, concessions.length) });
  } catch (err) {
    return next(err);
  }
}

async function approveConcession(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid concession ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const concession = await FeeConcession.findOne({ _id: req.params.id, schoolId });
    if (!concession) return res.status(404).json({ success: false, message: 'Concession not found.' });
    if (concession.status !== 'pending') {
      return res.status(400).json({ success: false, message: `Concession is already ${concession.status}.` });
    }

    let approvedAmt = req.body && req.body.approvedAmount !== undefined
      ? roundMoney(req.body.approvedAmount)
      : concession.concessionType === 'fixed' ? concession.requestedValue : 0;

    if (concession.invoiceId) {
      const inv = await FeeInvoice.findOne({ _id: concession.invoiceId, schoolId });
      if (inv && inv.status !== 'Cancelled' && inv.status !== 'Paid') {
        if (!req.body || req.body.approvedAmount === undefined) {
          approvedAmt = concession.concessionType === 'percentage'
            ? roundMoney((inv.subtotal * concession.requestedValue) / 100)
            : roundMoney(concession.requestedValue);
        }
        const totals = computeInvoiceTotals({
          subtotal: inv.subtotal,
          concessionAmount: inv.concessionAmount + approvedAmt,
          lateFeeAmount: inv.lateFeeAmount,
          amountPaid: inv.amountPaid,
          dueDate: inv.dueDate,
          currentStatus: inv.status,
        });
        inv.concessionAmount = totals.concessionAmount;
        inv.totalAmount = totals.totalAmount;
        inv.balanceAmount = totals.balanceAmount;
        inv.status = totals.status;
        inv.auditHistory.push({
          action: 'Concession Applied',
          details: `Approved concession of ${approvedAmt}: ${concession.reason}`,
          performedBy: req.user._id,
        });
        await inv.save();
      }
    }

    const remarks = req.body && req.body.reviewRemarks ? String(req.body.reviewRemarks).trim() : '';
    concession.status = 'approved';
    concession.approvedAmount = Math.max(0, approvedAmt);
    concession.reviewRemarks = remarks;
    concession.approvedBy = req.user._id;
    concession.approvedAt = new Date();
    concession.history.push({ status: 'approved', remarks, performedBy: req.user._id });
    await concession.save();

    return res.status(200).json({ success: true, message: 'Concession approved.', concession });
  } catch (err) {
    return next(err);
  }
}

async function rejectConcession(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid concession ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const concession = await FeeConcession.findOne({ _id: req.params.id, schoolId });
    if (!concession) return res.status(404).json({ success: false, message: 'Concession not found.' });
    if (concession.status !== 'pending') {
      return res.status(400).json({ success: false, message: `Concession is already ${concession.status}.` });
    }

    const remarks = req.body && req.body.reviewRemarks ? String(req.body.reviewRemarks).trim() : '';
    concession.status = 'rejected';
    concession.reviewRemarks = remarks;
    concession.approvedBy = req.user._id;
    concession.approvedAt = new Date();
    concession.history.push({ status: 'rejected', remarks, performedBy: req.user._id });
    await concession.save();

    return res.status(200).json({ success: true, message: 'Concession rejected.', concession });
  } catch (err) {
    return next(err);
  }
}

module.exports = { createConcession, getConcessions, approveConcession, rejectConcession };
