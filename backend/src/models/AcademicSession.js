const mongoose = require('mongoose');

const SESSION_STATUSES = Object.freeze(['upcoming', 'active', 'completed']);

const academicSessionSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Academic session name is required (e.g., 2026-2027)'],
      trim: true,
      minlength: [4, 'Session name must be at least 4 characters'],
      maxlength: [40, 'Session name cannot exceed 40 characters'],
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
          return new Date(value) > new Date(this.startDate);
        },
        message: 'End date must be after start date',
      },
    },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    status: {
      type: String,
      enum: {
        values: SESSION_STATUSES,
        message: 'Status must be upcoming, active, or completed',
      },
      default: 'upcoming',
    },
    isCurrent: {
      type: Boolean,
      default: false,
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

// Unique session name per school
academicSessionSchema.index({ schoolId: 1, name: 1 }, { unique: true });

// Only one current session allowed per school
academicSessionSchema.index(
  { schoolId: 1, isCurrent: 1 },
  {
    unique: true,
    partialFilterExpression: { isCurrent: true },
  }
);

academicSessionSchema.index({ schoolId: 1, status: 1, startDate: -1 });

const AcademicSession = mongoose.model('AcademicSession', academicSessionSchema);
AcademicSession.STATUSES = SESSION_STATUSES;

module.exports = AcademicSession;
