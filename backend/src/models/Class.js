const mongoose = require('mongoose');

const CLASS_STATUSES = Object.freeze(['active', 'inactive']);

const classSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Class name is required (e.g., Grade 1, Nursery)'],
      trim: true,
      minlength: [1, 'Class name is required'],
      maxlength: [60, 'Class name cannot exceed 60 characters'],
    },
    numericLevel: {
      type: Number,
      required: [true, 'Numeric level is required'],
      min: [-5, 'Numeric level cannot be less than -5'],
      max: [20, 'Numeric level cannot exceed 20'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [250, 'Description cannot exceed 250 characters'],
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
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'academicSessionId is required'],
      index: true,
    },
    classTeacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
      default: null,
    },
    capacity: {
      type: Number,
      required: [true, 'Capacity is required'],
      min: [1, 'Capacity must be at least 1'],
      max: [1000, 'Capacity cannot exceed 1000'],
      default: 40,
    },
    status: {
      type: String,
      enum: { values: CLASS_STATUSES, message: 'Status must be active or inactive' },
      default: 'active',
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

// Prevent duplicate class names within the same school and academic session
classSchema.index({ schoolId: 1, academicSessionId: 1, name: 1 }, { unique: true });
classSchema.index({ schoolId: 1, academicSessionId: 1, numericLevel: 1 });

const ClassModel = mongoose.model('Class', classSchema);
ClassModel.STATUSES = CLASS_STATUSES;

module.exports = ClassModel;
