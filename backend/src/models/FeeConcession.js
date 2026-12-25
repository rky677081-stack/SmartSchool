const mongoose = require('mongoose');

const CONCESSION_TYPES = Object.freeze(['fixed', 'percentage']);
const CONCESSION_STATUSES = Object.freeze(['pending', 'approved', 'rejected']);

const concessionHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: CONCESSION_STATUSES, required: true },
    remarks: { type: String, trim: true, default: '' },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    performedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const feeConcessionSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'studentId is required'],
      index: true,
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeInvoice',
      default: null,
    },
    feeCategoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeCategory',
      default: null,
    },
    concessionType: {
      type: String,
      required: [true, 'concessionType is required'],
      enum: { values: CONCESSION_TYPES, message: 'concessionType must be fixed or percentage' },
    },
    requestedValue: {
      type: Number,
      required: [true, 'requestedValue is required'],
      min: [0.01, 'requestedValue must be greater than 0'],
      validate: {
        validator(val) {
          if (this.concessionType === 'percentage') return val <= 100;
          return true;
        },
        message: 'Percentage concession cannot exceed 100%',
      },
    },
    approvedAmount: { type: Number, min: 0, default: 0 },
    reason: {
      type: String,
      required: [true, 'Reason is required'],
      trim: true,
      minlength: [5, 'Please provide a brief reason (min 5 characters)'],
      maxlength: [400, 'Reason cannot exceed 400 characters'],
    },
    status: {
      type: String,
      enum: { values: CONCESSION_STATUSES, message: 'Invalid concession status' },
      default: 'pending',
    },
    reviewRemarks: { type: String, trim: true, maxlength: 300, default: '' },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    history: { type: [concessionHistorySchema], default: [] },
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

feeConcessionSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

const FeeConcession = mongoose.model('FeeConcession', feeConcessionSchema);
FeeConcession.CONSTANTS = Object.freeze({ CONCESSION_TYPES, CONCESSION_STATUSES });

module.exports = FeeConcession;
