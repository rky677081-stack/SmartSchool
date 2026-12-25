const mongoose = require('mongoose');
const FeePayment = require('../models/FeePayment');
const FeeInvoice = require('../models/FeeInvoice');
const { ROLES } = require('../constants/roles');
const { isValidObjectId, escapeRegex, getPagination, paginationMeta, handleMongooseError } = require('../utils/schoolScope');
const { resolveFeeSchoolId, getAuthorizedStudentIdsForPortalUser } = require('../utils/feeScope');
const {
  roundMoney,
  generateReceiptNumber,
  generateTransactionRef,
  computeInvoiceTotals,
  supportsTransactions,
  streamReceiptPdf,
} = require('../utils/feeUtils');

async function recordPayment(req, res, next) {
  let session = null;
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { invoiceId, amount, paymentMethod, transactionReference, paymentDate, remarks = '' } = req.body || {};
    if (!isValidObjectId(invoiceId)) return res.status(400).json({ success: false, message: 'Valid invoiceId is required.' });
    if (!FeePayment.CONSTANTS.PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: 'Invalid payment method.' });
    }

    const parsedAmount = roundMoney(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Payment amount must be greater than 0.' });
    }

    const txRef = (transactionReference ? String(transactionReference).trim().toUpperCase() : '') || generateTransactionRef();

    const useTx = await supportsTransactions(mongoose);
    let createdPayment = null;
    let updatedInvoice = null;

    const executeWork = async (dbSession) => {
      const invoice = await FeeInvoice.findOne({ _id: invoiceId, schoolId }).session(dbSession || null);
      if (!invoice) {
        const e = new Error('Invoice not found in this school.');
        e.status = 404;
        throw e;
      }
      if (invoice.status === 'Cancelled' || invoice.status === 'Paid') {
        const e = new Error(`Cannot record payment against a ${invoice.status} invoice.`);
        e.status = 400;
        throw e;
      }
      if (parsedAmount > invoice.balanceAmount) {
        const e = new Error(`Overpayment blocked: amount (${parsedAmount}) exceeds remaining balance (${invoice.balanceAmount}).`);
        e.status = 400;
        throw e;
      }

      const previousBalance = invoice.balanceAmount;
      const totals = computeInvoiceTotals({
        subtotal: invoice.subtotal,
        concessionAmount: invoice.concessionAmount,
        lateFeeAmount: invoice.lateFeeAmount,
        amountPaid: invoice.amountPaid + parsedAmount,
        dueDate: invoice.dueDate,
        currentStatus: invoice.status,
      });

      const paymentDocs = await FeePayment.create(
        [
          {
            receiptNumber: generateReceiptNumber(),
            invoiceId: invoice._id,
            studentId: invoice.studentId,
            amount: parsedAmount,
            previousBalance,
            remainingBalance: totals.balanceAmount,
            paymentMethod,
            transactionReference: txRef,
            paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
            remarks: String(remarks || '').trim(),
            paymentStatus: 'Recorded',
            recordedBy: req.user._id,
            schoolId,
            auditHistory: [{ action: 'Recorded', reason: `${paymentMethod} payment of ${parsedAmount}`, performedBy: req.user._id }],
          },
        ],
        dbSession ? { session: dbSession } : {}
      );
      createdPayment = paymentDocs[0];

      invoice.amountPaid = totals.amountPaid;
      invoice.balanceAmount = totals.balanceAmount;
      invoice.status = totals.status;
      invoice.auditHistory.push({
        action: 'Payment Recorded',
        details: `Receipt ${createdPayment.receiptNumber}: ${parsedAmount} via ${paymentMethod}`,
        performedBy: req.user._id,
      });
      await invoice.save(dbSession ? { session: dbSession } : {});
      updatedInvoice = invoice;
    };

    if (useTx) {
      session = await mongoose.startSession();
      await session.withTransaction(() => executeWork(session));
    } else {
      await executeWork(null);
    }

    return res.status(201).json({
      success: true,
      message: 'Payment recorded successfully.',
      payment: createdPayment,
      invoice: updatedInvoice,
      transactionUsed: useTx,
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    const handled = handleMongooseError(res, err, 'Duplicate transaction reference or receipt number.');
    if (handled) return handled;
    return next(err);
  } finally {
    if (session) await session.endSession();
  }
}

async function getPayments(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req, { allowStudentParent: true });
    if (error) return res.status(status).json({ success: false, message: error });

    const filter = { schoolId };
    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const ids = await getAuthorizedStudentIdsForPortalUser(req.user, schoolId);
      filter.studentId = { $in: ids };
    } else if (req.query.studentId && isValidObjectId(req.query.studentId)) {
      filter.studentId = req.query.studentId;
    }
    if (req.query.invoiceId && isValidObjectId(req.query.invoiceId)) filter.invoiceId = req.query.invoiceId;
    if (req.query.paymentMethod && FeePayment.CONSTANTS.PAYMENT_METHODS.includes(req.query.paymentMethod)) {
      filter.paymentMethod = req.query.paymentMethod;
    }
    if (req.query.paymentStatus && FeePayment.CONSTANTS.PAYMENT_STATUSES.includes(req.query.paymentStatus)) {
      filter.paymentStatus = req.query.paymentStatus;
    }
    if (req.query.q && String(req.query.q).trim()) {
      const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
      filter.$or = [{ receiptNumber: rx }, { transactionReference: rx }];
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, payments] = await Promise.all([
      FeePayment.countDocuments(filter),
      FeePayment.find(filter)
        .populate('studentId', 'firstName lastName admissionNumber classId sectionId')
        .populate('invoiceId', 'invoiceNumber billingPeriod totalAmount balanceAmount status')
        .populate('recordedBy', 'fullName')
        .sort({ paymentDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({ success: true, payments, pagination: paginationMeta(total, page, limit, payments.length) });
  } catch (err) {
    return next(err);
  }
}

async function getPaymentById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid payment ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req, { allowStudentParent: true });
    if (error) return res.status(status).json({ success: false, message: error });

    const payment = await FeePayment.findOne({ _id: req.params.id, schoolId })
      .populate('studentId', 'firstName lastName admissionNumber classId sectionId userId linkedParentIds')
      .populate('invoiceId', 'invoiceNumber billingPeriod totalAmount balanceAmount status')
      .populate('recordedBy', 'fullName')
      .populate('verifiedBy', 'fullName')
      .populate('reversedBy', 'fullName');
    if (!payment) return res.status(404).json({ success: false, message: 'Payment not found.' });

    if (req.user.role === ROLES.STUDENT && (!payment.studentId.userId || payment.studentId.userId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (req.user.role === ROLES.PARENT && !(payment.studentId.linkedParentIds || []).some((p) => p.toString() === req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    return res.status(200).json({ success: true, payment });
  } catch (err) {
    return next(err);
  }
}

async function verifyPayment(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid payment ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const payment = await FeePayment.findOne({ _id: req.params.id, schoolId });
    if (!payment) return res.status(404).json({ success: false, message: 'Payment not found.' });
    if (payment.paymentStatus !== 'Recorded') {
      return res.status(400).json({ success: false, message: `Payment is already ${payment.paymentStatus}.` });
    }

    payment.paymentStatus = 'Verified';
    payment.verifiedBy = req.user._id;
    payment.verifiedAt = new Date();
    payment.auditHistory.push({ action: 'Verified', reason: 'Payment verified by administrator', performedBy: req.user._id });
    await payment.save();

    return res.status(200).json({ success: true, message: 'Payment verified.', payment });
  } catch (err) {
    return next(err);
  }
}

async function reversePayment(req, res, next) {
  let session = null;
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid payment ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const reason = req.body && req.body.reason ? String(req.body.reason).trim() : '';
    if (!reason || reason.length < 3) {
      return res.status(400).json({ success: false, message: 'A reversal reason (min 3 characters) is required.' });
    }

    const useTx = await supportsTransactions(mongoose);
    let paymentOut = null;

    const executeWork = async (dbSession) => {
      const payment = await FeePayment.findOne({ _id: req.params.id, schoolId }).session(dbSession || null);
      if (!payment) {
        const e = new Error('Payment not found.');
        e.status = 404;
        throw e;
      }
      if (payment.paymentStatus === 'Reversed') {
        const e = new Error('Payment is already reversed.');
        e.status = 400;
        throw e;
      }

      const invoice = await FeeInvoice.findOne({ _id: payment.invoiceId, schoolId }).session(dbSession || null);
      if (invoice) {
        const totals = computeInvoiceTotals({
          subtotal: invoice.subtotal,
          concessionAmount: invoice.concessionAmount,
          lateFeeAmount: invoice.lateFeeAmount,
          amountPaid: Math.max(0, invoice.amountPaid - payment.amount),
          dueDate: invoice.dueDate,
          currentStatus: invoice.status,
        });
        invoice.amountPaid = totals.amountPaid;
        invoice.balanceAmount = totals.balanceAmount;
        invoice.status = totals.status;
        invoice.auditHistory.push({
          action: 'Payment Reversed',
          details: `Receipt ${payment.receiptNumber} (${payment.amount}): ${reason}`,
          performedBy: req.user._id,
        });
        await invoice.save(dbSession ? { session: dbSession } : {});
      }

      payment.paymentStatus = 'Reversed';
      payment.reversedBy = req.user._id;
      payment.reversedAt = new Date();
      payment.reversalReason = reason;
      payment.auditHistory.push({ action: 'Reversed', reason, performedBy: req.user._id });
      await payment.save(dbSession ? { session: dbSession } : {});
      paymentOut = payment;
    };

    if (useTx) {
      session = await mongoose.startSession();
      await session.withTransaction(() => executeWork(session));
    } else {
      await executeWork(null);
    }

    return res.status(200).json({ success: true, message: 'Payment reversed and invoice balance updated.', payment: paymentOut });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    return next(err);
  } finally {
    if (session) await session.endSession();
  }
}

async function buildReceiptData(req) {
  if (!isValidObjectId(req.params.id)) return { status: 400, error: 'Invalid payment ID.' };
  const { schoolId, status, error } = resolveFeeSchoolId(req, { allowStudentParent: true });
  if (error) return { status, error };

  const payment = await FeePayment.findOne({ _id: req.params.id, schoolId })
    .populate('studentId', 'firstName lastName admissionNumber classId sectionId userId linkedParentIds')
    .populate('invoiceId', 'invoiceNumber billingPeriod totalAmount');
  if (!payment) return { status: 404, error: 'Payment receipt not found.' };

  if (req.user.role === ROLES.STUDENT && (!payment.studentId.userId || payment.studentId.userId.toString() !== req.user._id.toString())) {
    return { status: 403, error: 'Access denied.' };
  }
  if (req.user.role === ROLES.PARENT && !(payment.studentId.linkedParentIds || []).some((p) => p.toString() === req.user._id.toString())) {
    return { status: 403, error: 'Access denied.' };
  }

  return {
    receipt: {
      paymentId: payment._id.toString(),
      receiptNumber: payment.receiptNumber,
      transactionReference: payment.transactionReference,
      studentName: `${payment.studentId.firstName} ${payment.studentId.lastName}`,
      admissionNumber: payment.studentId.admissionNumber,
      className: payment.studentId.classId,
      sectionName: payment.studentId.sectionId,
      invoiceNumber: payment.invoiceId ? payment.invoiceId.invoiceNumber : '—',
      paymentDate: payment.paymentDate,
      paymentMethod: payment.paymentMethod,
      paymentStatus: payment.paymentStatus,
      amount: payment.amount,
      previousBalance: payment.previousBalance,
      remainingBalance: payment.remainingBalance,
      remarks: payment.remarks,
    },
  };
}

async function getReceipt(req, res, next) {
  try {
    const out = await buildReceiptData(req);
    if (out.error) return res.status(out.status).json({ success: false, message: out.error });
    return res.status(200).json({ success: true, receipt: out.receipt });
  } catch (err) {
    return next(err);
  }
}

async function downloadReceiptPdf(req, res, next) {
  try {
    const out = await buildReceiptData(req);
    if (out.error) return res.status(out.status).json({ success: false, message: out.error });
    return streamReceiptPdf(res, out.receipt);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  recordPayment,
  getPayments,
  getPaymentById,
  verifyPayment,
  reversePayment,
  getReceipt,
  downloadReceiptPdf,
};
