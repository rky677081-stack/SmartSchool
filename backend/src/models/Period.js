const mongoose = require('mongoose');
const { timeToMinutes, isValidTimeRange } = require('../utils/examUtils');
const { DAYS_OF_WEEK, DEFAULT_WORKING_DAYS } = require('../utils/part10Scope');

const periodSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Period name is required'],
      trim: true,
      maxlength: [80, 'Period name cannot exceed 80 characters'],
    },
    periodNumber: {
      type: Number,
      required: [true, 'Period number is required'],
      min: [1, 'Period number must be at least 1'],
      max: [20, 'Period number cannot exceed 20'],
    },
    startTime: {
      type: String,
      required: [true, 'Start time is required (HH:MM)'],
      trim: true,
      validate: {
        validator: (v) => timeToMinutes(v) !== null,
        message: 'Start time must be in 24-hour HH:MM format',
      },
    },
    endTime: {
      type: String,
      required: [true, 'End time is required (HH:MM)'],
      trim: true,
      validate: [
        {
          validator: (v) => timeToMinutes(v) !== null,
          message: 'End time must be in 24-hour HH:MM format',
        },
        {
          validator(v) {
            return !this.startTime || isValidTimeRange(this.startTime, v);
          },
          message: 'End time must be later than start time.',
        },
      ],
    },
    isBreak: {
      type: Boolean,
      default: false,
    },
    workingDays: {
      type: [String],
      default: () => [...DEFAULT_WORKING_DAYS],
      validate: {
        validator: (days) =>
          Array.isArray(days) &&
          days.length > 0 &&
          days.every((d) => DAYS_OF_WEEK.includes(d)),
        message: 'workingDays must contain valid day names',
      },
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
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
        delete ret.__v;
        return ret;
      },
    },
  }
);

periodSchema.index({ schoolId: 1, periodNumber: 1 }, { unique: true });

const Period = mongoose.model('Period', periodSchema);

module.exports = Period;
