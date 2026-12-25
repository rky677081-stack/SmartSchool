const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { ROLES, VALID_ROLES } = require('../constants/roles');
const { SCHOOL_ID_REGEX } = require('../utils/validators');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ACCOUNT_STATUSES = Object.freeze(['PENDING', 'APPROVED', 'REJECTED', 'ACTIVE', 'SUSPENDED']);
const BCRYPT_SALT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters'],
      maxlength: [100, 'Full name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [150, 'Email address cannot exceed 150 characters'],
      validate: {
        validator: (value) => EMAIL_REGEX.test(value),
        message: 'Please provide a valid email address',
      },
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false,
    },
    role: {
      type: String,
      required: [true, 'User role is required'],
      enum: {
        values: VALID_ROLES,
        message: 'Role must be one of: ' + VALID_ROLES.join(', '),
      },
    },
    schoolId: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
      validate: {
        validator(value) {
          if (this.role === ROLES.SUPER_ADMIN) {
            return !value || SCHOOL_ID_REGEX.test(value);
          }
          return typeof value === 'string' && SCHOOL_ID_REGEX.test(value);
        },
        message: 'schoolId must be a 7-character code',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    accountStatus: {
      type: String,
      enum: {
        values: ACCOUNT_STATUSES,
        message: 'Invalid accountStatus',
      },
      default: 'ACTIVE',
      index: true,
    },
    mobileNumber: {
      type: String,
      trim: true,
      maxlength: [25, 'Mobile number cannot exceed 25 characters'],
      default: '',
    },
    termsAcceptedAt: {
      type: Date,
      default: null,
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    // Synced from Teacher.assignedClasses (Part 5) for teacher-scoped student access
    assignedClasses: {
      type: [
        {
          classId: { type: String, required: true, trim: true },
          sectionId: { type: String, trim: true, uppercase: true, default: '' },
          isClassTeacher: { type: Boolean, default: false },
        },
      ],
      default: [],
    },
    lastLogin: {
      type: Date,
      default: null,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    passwordResetTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    passwordResetExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.password;
        delete ret.passwordResetTokenHash;
        delete ret.passwordResetExpiresAt;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        delete ret.password;
        delete ret.passwordResetTokenHash;
        delete ret.passwordResetExpiresAt;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Indexes for fast lookups and school-level data isolation
userSchema.index({ schoolId: 1, role: 1 });
userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ passwordResetTokenHash: 1 }, { sparse: true });

// Hash password before saving whenever it is new or modified
userSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    return;
  }

  this.password = await bcrypt.hash(this.password, BCRYPT_SALT_ROUNDS);

  if (!this.isNew) {
    // Subtract 1 second so a newly signed token issued immediately after is still valid
    this.passwordChangedAt = new Date(Date.now() - 1000);
  }
});

// Verify a plaintext password against the stored bcrypt hash
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (typeof candidatePassword !== 'string' || !this.password) {
    return false;
  }
  return bcrypt.compare(candidatePassword, this.password);
};

// Check whether the user changed their password after a JWT was issued
userSchema.methods.changedPasswordAfter = function (jwtIssuedAtSeconds) {
  if (!this.passwordChangedAt) {
    return false;
  }
  const changedTimestampSeconds = Math.floor(this.passwordChangedAt.getTime() / 1000);
  return jwtIssuedAtSeconds < changedTimestampSeconds;
};

// Generate a cryptographically secure, single-use password reset token
userSchema.methods.createPasswordResetToken = function () {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresMinutes = Number(process.env.RESET_TOKEN_EXPIRES_MINUTES) || 15;

  this.passwordResetTokenHash = tokenHash;
  this.passwordResetExpiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);

  return { rawToken, expiresMinutes };
};

// Safe representation returned to clients (never contains password or reset tokens)
userSchema.methods.toSafeObject = function () {
  return {
    id: this._id.toString(),
    fullName: this.fullName,
    email: this.email,
    role: this.role,
    schoolId: this.schoolId ? this.schoolId.toString() : null,
    isActive: this.isActive,
    accountStatus: this.accountStatus || (this.isActive ? 'ACTIVE' : 'SUSPENDED'),
    mobileNumber: this.mobileNumber || '',
    isEmailVerified: this.isEmailVerified,
    lastLogin: this.lastLogin,
    passwordChangedAt: this.passwordChangedAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const User = mongoose.model('User', userSchema);
User.ACCOUNT_STATUSES = ACCOUNT_STATUSES;
module.exports = User;
