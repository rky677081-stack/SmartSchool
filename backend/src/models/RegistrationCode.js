const crypto = require('crypto');
const mongoose = require('mongoose');

const REGISTRATION_TYPES = Object.freeze(['STUDENT', 'PARENT', 'TEACHER']);

const usageEntrySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    usedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const registrationCodeSchema = new mongoose.Schema(
  {
    codeHash: {
      type: String,
      required: [true, 'codeHash is required'],
      unique: true,
      select: false,
    },
    codePrefix: {
      type: String,
      required: true,
      trim: true,
      maxlength: 12,
    },
    label: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    registrationType: {
      type: String,
      required: [true, 'registrationType is required'],
      enum: {
        values: REGISTRATION_TYPES,
        message: 'Registration code type must be STUDENT, PARENT, or TEACHER',
      },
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
    // Optional admin-issued child-link binding for PARENT registration/linking
    allowedStudentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
    },
    expiresAt: {
      type: Date,
      required: [true, 'expiresAt is required'],
      index: true,
    },
    maxUses: {
      type: Number,
      required: true,
      min: [1, 'maxUses must be at least 1'],
      max: [500, 'maxUses cannot exceed 500'],
      default: 1,
    },
    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    usageHistory: {
      type: [usageEntrySchema],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret.codeHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

registrationCodeSchema.statics.generateRawCode = function generateRawCode(type = 'STUDENT') {
  const tag = type === 'PARENT' ? 'PR' : type === 'TEACHER' ? 'TC' : 'ST';
  const rand = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `SM-${tag}-${rand.slice(0, 4)}-${rand.slice(4, 8)}-${rand.slice(8, 12)}`;
};

registrationCodeSchema.statics.normalizeCode = function normalizeCode(raw) {
  return String(raw || '').trim().toUpperCase();
};

registrationCodeSchema.statics.hashCode = function hashCode(raw) {
  const norm = this.normalizeCode(raw);
  return crypto.createHash('sha256').update(norm).digest('hex');
};

registrationCodeSchema.index({ schoolId: 1, registrationType: 1, isActive: 1, expiresAt: 1 });

const RegistrationCode = mongoose.model('RegistrationCode', registrationCodeSchema);
RegistrationCode.TYPES = REGISTRATION_TYPES;

module.exports = RegistrationCode;
