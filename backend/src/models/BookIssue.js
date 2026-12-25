const mongoose = require('mongoose');

const BORROWER_TYPES = Object.freeze(['student', 'teacher']);
const ISSUE_STATUSES = Object.freeze(['issued', 'returned', 'overdue']);

const fineAuditEntrySchema = new mongoose.Schema(
  {
    action: { type: String, enum: ['calculated', 'paid', 'waived'], required: true },
    amount: { type: Number, required: true, min: 0 },
    reason: { type: String, trim: true, maxlength: 400, default: '' },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const bookIssueSchema = new mongoose.Schema(
  {
    bookId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LibraryBook',
      required: [true, 'bookId is required'],
      index: true,
    },
    borrowerId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'borrowerId is required'],
      refPath: 'borrowerModel',
      index: true,
    },
    borrowerModel: {
      type: String,
      required: true,
      enum: ['Student', 'Teacher'],
    },
    borrowerType: {
      type: String,
      required: [true, 'borrowerType is required'],
      enum: { values: BORROWER_TYPES, message: 'borrowerType must be student or teacher' },
      index: true,
    },
    issueDate: {
      type: Date,
      required: [true, 'issueDate is required'],
      default: Date.now,
    },
    dueDate: {
      type: Date,
      required: [true, 'dueDate is required'],
      index: true,
      validate: {
        validator(v) {
          return !this.issueDate || new Date(v) >= new Date(this.issueDate);
        },
        message: 'Due date cannot be earlier than the issue date.',
      },
    },
    returnDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: { values: ISSUE_STATUSES, message: 'Invalid issue status' },
      default: 'issued',
      index: true,
    },
    renewalCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxRenewals: {
      type: Number,
      default: 2,
      min: 0,
    },
    dailyFineAmount: {
      type: Number,
      default: 5,
      min: 0,
    },
    maxFineAmount: {
      type: Number,
      default: 500,
      min: 0,
    },
    fineAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    finePaid: {
      type: Number,
      default: 0,
      min: 0,
    },
    fineWaived: {
      type: Boolean,
      default: false,
    },
    fineWaivedReason: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    fineAuditHistory: {
      type: [fineAuditEntrySchema],
      default: [],
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    returnedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        ret.unpaidFine = ret.fineWaived
          ? 0
          : Math.max(0, Number(((ret.fineAmount || 0) - (ret.finePaid || 0)).toFixed(2)));
        delete ret.__v;
        return ret;
      },
    },
  }
);

bookIssueSchema.pre('validate', function () {
  if (!this.borrowerModel && this.borrowerType) {
    this.borrowerModel = this.borrowerType === 'teacher' ? 'Teacher' : 'Student';
  }
});

bookIssueSchema.index({ schoolId: 1, status: 1, dueDate: 1 });
bookIssueSchema.index({ schoolId: 1, borrowerId: 1, issueDate: -1 });

const BookIssue = mongoose.model('BookIssue', bookIssueSchema);
BookIssue.BORROWER_TYPES = BORROWER_TYPES;
BookIssue.STATUSES = ISSUE_STATUSES;

module.exports = BookIssue;
