const mongoose = require('mongoose');
const {
  SCHOOL_ID_REGEX,
  generateSchoolId,
} = require('../utils/validators');

const schoolSchema = new mongoose.Schema(
  {
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      unique: true,
      trim: true,
      uppercase: true,
      match: [SCHOOL_ID_REGEX, 'schoolId must be a 7-character code'],
    },
    name: {
      type: String,
      required: [true, 'School name is required'],
      trim: true,
      minlength: [2, 'School name must be at least 2 characters'],
      maxlength: [160, 'School name cannot exceed 160 characters'],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 150,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 25,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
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
        ret.schoolId = String(ret.schoolId || '');
        delete ret.__v;
        return ret;
      },
    },
  }
);

schoolSchema.index({ schoolId: 1 }, { unique: true });

/**
 * Generates a unique 7-character schoolId by checking the School collection and retrying.
 */
schoolSchema.statics.generateUniqueSchoolId = async function generateUniqueSchoolId(maxAttempts = 20) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generateSchoolId();
    const exists = await this.exists({ schoolId: candidate });
    if (!exists) return candidate;
  }
  throw new Error('Unable to generate a unique 7-character schoolId after multiple attempts.');
};

const School = mongoose.model('School', schoolSchema);

module.exports = School;
