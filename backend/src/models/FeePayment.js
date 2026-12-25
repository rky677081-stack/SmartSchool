const mongoose = require('mongoose');

const PAYMENT_METHODS = Object.freeze(['Cash', 'UPI', 'Bank Transfer', 'Card', 'Cheque', 'Other']);
const PAYMENT_STATUSES = Object.freeze(['Recorded', 'Verified', 'Reversed']);

const paymentAuditSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    reason: { type: String, trim: true, default: '' },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    performedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const feePaymentSchema = new mongoose.Schema(
  {
    receiptNumber: { type: String, required: true, trim: true, uppercase: true },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeInvoice',
      required: [true, 'invoiceId is required'],
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'studentId is required'],
      index: true,
    },
    amount: {
      type: Number,
      required: [true, 'Payment amount is required'],
      min: [0.01, 'Payment amount must be greater than 0'],
    },
    previousBalance: { type: Number, required: true, min: 0 },
    remainingBalance: { type: Number, required: true, min: 0 },
    paymentMethod: {
      type: String,
      required: [true, 'Payment method is required'],
      enum: { values: PAYMENT_METHODS, message: 'Invalid payment method' },
    },
    transactionReference: { type: String, required: true, trim: true, uppercase: true },
    paymentDate: { type: Date, default: Date.now },
    remarks: { type: String, trim: true, maxlength: 300, default: '' },
    paymentStatus: {
      type: String,
      enum: { values: PAYMENT_STATUSES, message: 'Invalid payment status' },
      default: 'Recorded',
    },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reversedAt: { type: Date, default: null },
    reversalReason: { type: String, trim: true, default: '' },
    auditHistory: { type: [paymentAuditSchema], default: [] },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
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

feePaymentSchema.index({ schoolId: 1, receiptNumber: 1 }, { unique: true });
feePaymentSchema.index({ schoolId: 1, transactionReference: 1 }, { unique: true });
feePaymentSchema.index({ schoolId: 1, paymentDate: -1, paymentStatus: 1 });

const FeePayment = mongoose.model('FeePayment', feePaymentSchema);
FeePayment.CONSTANTS = Object.freeze({ PAYMENT_METHODS, PAYMENT_STATUSES });

module.exports = FeePayment;
