const mongoose = require('mongoose');

const INVOICE_STATUSES = Object.freeze([
  'Draft',
  'Unpaid',
  'Partially Paid',
  'Paid',
  'Overdue',
  'Cancelled',
]);

const invoiceItemSchema = new mongoose.Schema(
  {
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeeCategory' },
    categoryName: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    frequency: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const auditSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    details: { type: String, trim: true, default: '' },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    performedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const feeInvoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'studentId is required'],
      index: true,
    },
    feeAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentFeeAssignment',
      required: [true, 'feeAssignmentId is required'],
      index: true,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'academicSessionId is required'],
      index: true,
    },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    billingPeriod: {
      type: String,
      required: [true, 'billingPeriod is required (e.g. 2026-12 or 2026-Q4)'],
      trim: true,
      maxlength: 40,
    },
    items: { type: [invoiceItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    concessionAmount: { type: Number, default: 0, min: 0 },
    lateFeeAmount: { type: Number, default: 0, min: 0 },
    lateFeeBreakdown: { type: String, default: '' },
    lateFeeAppliedAt: { type: Date, default: null },
    lateFeeWaived: { type: Boolean, default: false },
    lateFeeWaivedReason: { type: String, default: '' },
    lateFeeWaivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    totalAmount: { type: Number, required: true, min: 0 },
    amountPaid: { type: Number, default: 0, min: 0 },
    balanceAmount: { type: Number, required: true, min: 0 },
    issueDate: { type: Date, default: Date.now },
    dueDate: { type: Date, required: true },
    status: {
      type: String,
      enum: { values: INVOICE_STATUSES, message: 'Invalid invoice status' },
      default: 'Unpaid',
    },
    cancellationReason: { type: String, default: '' },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelledAt: { type: Date, default: null },
    auditHistory: { type: [auditSchema], default: [] },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

feeInvoiceSchema.index({ schoolId: 1, invoiceNumber: 1 }, { unique: true });
// Prevent duplicate invoices for the same fee assignment & billing period
feeInvoiceSchema.index({ schoolId: 1, feeAssignmentId: 1, billingPeriod: 1 }, { unique: true });
feeInvoiceSchema.index({ schoolId: 1, status: 1, dueDate: 1 });

const FeeInvoice = mongoose.model('FeeInvoice', feeInvoiceSchema);
FeeInvoice.STATUSES = INVOICE_STATUSES;

module.exports = FeeInvoice;
