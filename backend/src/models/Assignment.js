const mongoose = require('mongoose');

const ASSIGNMENT_STATUSES = Object.freeze(['draft', 'published', 'closed']);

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

const assignmentSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Assignment title is required'],
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    description: {
      type: String,
      required: [true, 'Assignment description is required'],
      trim: true,
      maxlength: [4000, 'Description cannot exceed 4000 characters'],
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'academicSessionId is required'],
      index: true,
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: [true, 'classId is required'],
      index: true,
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      default: null,
      index: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'subjectId is required'],
      index: true,
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
      required: [true, 'teacherId is required'],
      index: true,
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
    },
    assignedDate: {
      type: Date,
      required: [true, 'Assigned date is required'],
      default: Date.now,
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required'],
      validate: {
        validator(v) {
          return !this.assignedDate || new Date(v) >= new Date(this.assignedDate);
        },
        message: 'Due date cannot be earlier than the assigned date.',
      },
    },
    maximumMarks: {
      type: Number,
      required: [true, 'Maximum marks is required'],
      min: [1, 'Maximum marks must be at least 1'],
      max: [1000, 'Maximum marks cannot exceed 1000'],
      default: 100,
    },
    status: {
      type: String,
      enum: { values: ASSIGNMENT_STATUSES, message: 'Invalid assignment status' },
      default: 'published',
      index: true,
    },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    createdBy: {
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
        if (Array.isArray(ret.attachments)) {
          ret.attachments = ret.attachments.map((att) => ({
            originalName: att.originalName,
            storedName: att.storedName,
            mimeType: att.mimeType,
            size: att.size,
            uploadedAt: att.uploadedAt,
            downloadUrl: `/api/assignments/${ret._id}/files/${att.storedName}`,
          }));
        }
        delete ret.__v;
        return ret;
      },
    },
  }
);

assignmentSchema.index({ schoolId: 1, classId: 1, sectionId: 1, status: 1, dueDate: -1 });
assignmentSchema.index({ schoolId: 1, teacherId: 1, dueDate: -1 });

const Assignment = mongoose.model('Assignment', assignmentSchema);
Assignment.STATUSES = ASSIGNMENT_STATUSES;

module.exports = Assignment;
