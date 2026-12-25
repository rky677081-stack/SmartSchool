const mongoose = require('mongoose');

const gradeScaleSchema = new mongoose.Schema(
  {
    gradeName: {
      type: String,
      required: [true, 'gradeName is required'],
      trim: true,
      uppercase: true,
      maxlength: [10, 'gradeName cannot exceed 10 characters'],
    },
    minimumPercentage: {
      type: Number,
      required: [true, 'minimumPercentage is required'],
      min: [0, 'Minimum percentage cannot be less than 0'],
      max: [100, 'Minimum percentage cannot exceed 100'],
    },
    maximumPercentage: {
      type: Number,
      required: [true, 'maximumPercentage is required'],
      min: [0, 'Maximum percentage cannot be less than 0'],
      max: [100, 'Maximum percentage cannot exceed 100'],
      validate: {
        validator(value) {
          if (this.minimumPercentage === undefined) return true;
          return value >= this.minimumPercentage;
        },
        message: 'maximumPercentage must be greater than or equal to minimumPercentage',
      },
    },
    remarks: { type: String, trim: true, maxlength: 120, default: '' },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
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

gradeScaleSchema.index({ schoolId: 1, academicSessionId: 1, gradeName: 1 }, { unique: true });

module.exports = mongoose.model('GradeScale', gradeScaleSchema);
