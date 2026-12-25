const mongoose = require('mongoose');

const FREQUENCIES = Object.freeze(['Monthly', 'Quarterly', 'Half-Yearly', 'Annually', 'One-Time']);
const STRUCTURE_STATUSES = Object.freeze(['active', 'inactive']);
const LATE_FEE_TYPES = Object.freeze(['fixed', 'percentage']);

const feeItemSchema = new mongoose.Schema(
  {
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeCategory',
      required: [true, 'categoryId is required'],
    },
    categoryName: { type: String, trim: true, default: '' },
    amount: {
      type: Number,
      required: [true, 'Fee amount is required'],
      min: [0.01, 'Fee amount must be greater than 0'],
    },
    frequency: {
      type: String,
      enum: { values: FREQUENCIES, message: 'Invalid payment frequency' },
      default: 'Monthly',
    },
    dueDay: { type: Number, min: 1, max: 31, default: 10 },
    description: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { _id: false }
);

const lateFeeSettingsSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    feeType: { type: String, enum: LATE_FEE_TYPES, default: 'fixed' },
    value: { type: Number, min: 0, default: 0 },
    perDayEnabled: { type: Boolean, default: false },
    perDayAmount: { type: Number, min: 0, default: 0 },
    maxLateFee: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const feeStructureSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Fee structure name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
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
    },
    feeItems: {
      type: [feeItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one fee item is required in a fee structure',
      },
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required'],
    },
    lateFeeSettings: {
      type: lateFeeSettingsSchema,
      default: () => ({ enabled: false }),
    },
    description: { type: String, trim: true, maxlength: 300, default: '' },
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
      enum: { values: STRUCTURE_STATUSES, message: 'Status must be active or inactive' },
      default: 'active',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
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

// Prevent duplicate fee structures for the same applicable configuration
feeStructureSchema.index(
  { schoolId: 1, academicSessionId: 1, classId: 1, sectionId: 1, name: 1 },
  { unique: true }
);

const FeeStructure = mongoose.model('FeeStructure', feeStructureSchema);
FeeStructure.CONSTANTS = Object.freeze({ FREQUENCIES, STRUCTURE_STATUSES, LATE_FEE_TYPES });

module.exports = FeeStructure;
