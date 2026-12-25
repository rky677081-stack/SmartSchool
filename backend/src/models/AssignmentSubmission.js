const mongoose = require('mongoose');

const SUBMISSION_STATUSES = Object.freeze([
  'Pending',
  'Submitted',
  'Late',
  'Reviewed',
  'Returned for Correction',
]);

const attachmentSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    storedName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true, trim: true },
    size: { type: Number, required: true, min: 1 },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const assignmentSubmissionSchema = new mongoose.Schema(
  {
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
      required: [true, 'assignmentId is required'],
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'studentId is required'],
      index: true,
    },
    submissionText: {
      type: String,
      trim: true,
      maxlength: [4000, 'Submission text cannot exceed 4000 characters'],
      default: '',
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: { values: SUBMISSION_STATUSES, message: 'Invalid submission status' },
      default: 'Submitted',
      index: true,
    },
    marks: {
      type: Number,
      default: null,
      min: [0, 'Marks cannot be negative'],
    },
    feedback: {
      type: String,
      trim: true,
      maxlength: [1500, 'Feedback cannot exceed 1500 characters'],
      default: '',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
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
        if (Array.isArray(ret.attachments)) {
          ret.attachments = ret.attachments.map((att) => ({
            originalName: att.originalName,
            storedName: att.storedName,
            mimeType: att.mimeType,
            size: att.size,
            uploadedAt: att.uploadedAt,
            downloadUrl: `/api/assignment-submissions/${ret._id}/files/${att.storedName}`,
          }));
        }
        delete ret.__v;
        return ret;
      },
    },
  }
);

assignmentSubmissionSchema.index(
  { schoolId: 1, assignmentId: 1, studentId: 1 },
  { unique: true }
);

const AssignmentSubmission = mongoose.model('AssignmentSubmission', assignmentSubmissionSchema);
AssignmentSubmission.STATUSES = SUBMISSION_STATUSES;

module.exports = AssignmentSubmission;
