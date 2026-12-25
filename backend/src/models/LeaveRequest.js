const mongoose = require('mongoose');

const APPLICANT_TYPES = Object.freeze(['student', 'teacher']);
const LEAVE_TYPES = Object.freeze(['sick', 'casual', 'personal', 'emergency', 'academic', 'other']);
const LEAVE_STATUSES = Object.freeze(['pending', 'approved', 'rejected']);

const reviewEntrySchema = new mongoose.Schema(
  {
    status: { type: String, enum: LEAVE_STATUSES, required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    remarks: { type: String, trim: true, maxlength: 300, default: '' },
    reviewedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const leaveRequestSchema = new mongoose.Schema(
  {
    applicantId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'applicantId is required'],
      refPath: 'applicantModel',
      index: true,
    },
    applicantModel: {
      type: String,
      required: true,
      enum: ['Student', 'Teacher'],
    },
    applicantType: {
      type: String,
      required: [true, 'applicantType is required'],
      enum: { values: APPLICANT_TYPES, message: 'applicantType must be student or teacher' },
    },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    leaveType: {
      type: String,
      required: [true, 'leaveType is required'],
      enum: { values: LEAVE_TYPES, message: 'Invalid leave type' },
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
      validate: {
        validator(value) {
          if (!this.startDate || !value) return true;
          return new Date(value) >= new Date(this.startDate);
        },
        message: 'End date must be on or after start date',
      },
    },
    reason: {
      type: String,
      required: [true, 'Reason is required'],
      trim: true,
      minlength: [5, 'Please provide a brief reason (at least 5 characters)'],
      maxlength: [500, 'Reason cannot exceed 500 characters'],
    },
    supportingDocument: {
      originalName: { type: String, trim: true, maxlength: 255 },
      storedName: { type: String, trim: true, maxlength: 255 },
      mimeType: { type: String, trim: true },
      size: { type: Number, min: 1 },
      uploadedAt: { type: Date },
    },
    status: {
      type: String,
      enum: { values: LEAVE_STATUSES, message: 'Invalid leave status' },
      default: 'pending',
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewRemarks: { type: String, trim: true, maxlength: 300, default: '' },
    reviewHistory: { type: [reviewEntrySchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        if (ret.supportingDocument && ret.supportingDocument.storedName) {
          ret.supportingDocument = {
            originalName: ret.supportingDocument.originalName,
            mimeType: ret.supportingDocument.mimeType,
            size: ret.supportingDocument.size,
            uploadedAt: ret.supportingDocument.uploadedAt,
            url: `/api/leaves/${ret.id}/document`,
          };
        } else {
          ret.supportingDocument = null;
        }
        delete ret.__v;
        return ret;
      },
    },
  }
);

leaveRequestSchema.index({ schoolId: 1, status: 1, startDate: -1 });
leaveRequestSchema.index({ schoolId: 1, applicantType: 1, applicantId: 1 });

const LeaveRequest = mongoose.model('LeaveRequest', leaveRequestSchema);
LeaveRequest.CONSTANTS = Object.freeze({ APPLICANT_TYPES, LEAVE_TYPES, LEAVE_STATUSES });

module.exports = LeaveRequest;
