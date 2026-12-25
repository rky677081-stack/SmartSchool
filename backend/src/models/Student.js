const mongoose = require('mongoose');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+\d\s\-()]{7,20}$/;
const SESSION_REGEX = /^\d{4}-\d{4}$/;

const GENDERS = Object.freeze(['Male', 'Female', 'Other', 'Prefer not to say']);
const BLOOD_GROUPS = Object.freeze(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']);
const GUARDIAN_RELATIONSHIPS = Object.freeze(['Father', 'Mother', 'Guardian', 'Other']);
const STUDENT_STATUSES = Object.freeze(['Active', 'Inactive', 'Graduated', 'Transferred', 'Suspended']);
const DOCUMENT_TYPES = Object.freeze([
  'birth_certificate',
  'previous_school_certificate',
  'other',
]);

const fileMetaSchema = new mongoose.Schema(
  {
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    storedName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    size: {
      type: Number,
      required: true,
      min: 1,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    docType: {
      type: String,
      enum: DOCUMENT_TYPES,
      default: 'other',
      required: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    storedName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    size: {
      type: Number,
      required: true,
      min: 1,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const promotionHistorySchema = new mongoose.Schema(
  {
    fromSession: { type: String, required: true, trim: true },
    fromClass: { type: String, required: true, trim: true },
    fromSection: { type: String, required: true, trim: true },
    toSession: { type: String, required: true, trim: true },
    toClass: { type: String, required: true, trim: true },
    toSection: { type: String, required: true, trim: true },
    promotedAt: { type: Date, default: Date.now },
    promotedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: true }
);

const studentSchema = new mongoose.Schema(
  {
    // Academic Identity
    admissionNumber: {
      type: String,
      required: [true, 'Admission number is required'],
      trim: true,
      uppercase: true,
      minlength: [2, 'Admission number must be at least 2 characters'],
      maxlength: [40, 'Admission number cannot exceed 40 characters'],
    },

    // Personal Information
    firstName: {
      type: String,
      required: [true, 'First name is required'],
      trim: true,
      minlength: [1, 'First name is required'],
      maxlength: [60, 'First name cannot exceed 60 characters'],
    },
    middleName: {
      type: String,
      trim: true,
      maxlength: [60, 'Middle name cannot exceed 60 characters'],
      default: '',
    },
    lastName: {
      type: String,
      required: [true, 'Last name is required'],
      trim: true,
      minlength: [1, 'Last name is required'],
      maxlength: [60, 'Last name cannot exceed 60 characters'],
    },
    dateOfBirth: {
      type: Date,
      required: [true, 'Date of birth is required'],
      validate: {
        validator(value) {
          return value instanceof Date && !Number.isNaN(value.getTime()) && value < new Date();
        },
        message: 'Date of birth must be a valid date in the past',
      },
    },
    gender: {
      type: String,
      required: [true, 'Gender is required'],
      enum: {
        values: GENDERS,
        message: 'Gender must be one of: ' + GENDERS.join(', '),
      },
    },
    bloodGroup: {
      type: String,
      enum: {
        values: BLOOD_GROUPS,
        message: 'Invalid blood group',
      },
      default: 'Unknown',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      validate: {
        validator(value) {
          if (!value) return true;
          return EMAIL_REGEX.test(value);
        },
        message: 'Please provide a valid student email address',
      },
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator(value) {
          if (!value) return true;
          return PHONE_REGEX.test(value);
        },
        message: 'Please provide a valid phone number',
      },
    },
    address: {
      type: String,
      trim: true,
      maxlength: [250, 'Address cannot exceed 250 characters'],
      default: '',
    },
    city: {
      type: String,
      trim: true,
      maxlength: [80, 'City cannot exceed 80 characters'],
      default: '',
    },
    state: {
      type: String,
      trim: true,
      maxlength: [80, 'State cannot exceed 80 characters'],
      default: '',
    },
    postalCode: {
      type: String,
      trim: true,
      maxlength: [20, 'Postal code cannot exceed 20 characters'],
      default: '',
    },

    // Parent / Guardian Information
    parentName: {
      type: String,
      required: [true, 'Parent or guardian name is required'],
      trim: true,
      minlength: [2, 'Parent/guardian name must be at least 2 characters'],
      maxlength: [100, 'Parent/guardian name cannot exceed 100 characters'],
    },
    parentEmail: {
      type: String,
      required: [true, 'Parent or guardian email is required'],
      trim: true,
      lowercase: true,
      validate: {
        validator: (value) => EMAIL_REGEX.test(value),
        message: 'Please provide a valid parent/guardian email address',
      },
    },
    parentPhone: {
      type: String,
      required: [true, 'Parent or guardian phone number is required'],
      trim: true,
      validate: {
        validator: (value) => PHONE_REGEX.test(value),
        message: 'Please provide a valid parent/guardian phone number',
      },
    },
    guardianRelationship: {
      type: String,
      enum: {
        values: GUARDIAN_RELATIONSHIPS,
        message: 'Relationship must be one of: ' + GUARDIAN_RELATIONSHIPS.join(', '),
      },
      default: 'Guardian',
    },

    // School & Academic Placement
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    academicSession: {
      type: String,
      required: [true, 'Academic session is required'],
      trim: true,
      validate: {
        validator: (value) => SESSION_REGEX.test(value),
        message: 'Academic session must follow YYYY-YYYY format (e.g., 2026-2027)',
      },
    },
    classId: {
      type: String,
      required: [true, 'Class is required'],
      trim: true,
      maxlength: [50, 'Class cannot exceed 50 characters'],
    },
    sectionId: {
      type: String,
      required: [true, 'Section is required'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Section cannot exceed 20 characters'],
    },
    rollNumber: {
      type: String,
      trim: true,
      maxlength: [30, 'Roll number cannot exceed 30 characters'],
      default: '',
    },
    admissionDate: {
      type: Date,
      required: [true, 'Admission date is required'],
      default: Date.now,
    },

    // File Metadata (actual files stored safely on disk, never inside MongoDB)
    profilePhoto: {
      type: fileMetaSchema,
      default: null,
    },
    documents: {
      type: [documentSchema],
      default: [],
    },

    // Status & Promotion Preparation
    status: {
      type: String,
      enum: {
        values: STUDENT_STATUSES,
        message: 'Invalid student status',
      },
      default: 'Active',
    },
    // Part 6 Academic Management References (preserves Part 4 string fields)
    academicSessionRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    classRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      default: null,
    },
    sectionRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      default: null,
    },
    enrollmentHistory: {
      type: [
        {
          academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', required: true },
          academicSessionName: { type: String, required: true, trim: true },
          classRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
          className: { type: String, required: true, trim: true },
          sectionRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true },
          sectionName: { type: String, required: true, trim: true },
          rollNumber: { type: String, trim: true, default: '' },
          status: { type: String, enum: ['active', 'completed', 'transferred'], default: 'active' },
          enrolledAt: { type: Date, default: Date.now },
          enrolledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        },
      ],
      default: [],
    },
    promotionHistory: {
      type: [promotionHistorySchema],
      default: [],
    },

    // Optional links for Student/Parent portal RBAC
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    linkedParentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },

    // Audit & Soft Delete
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Virtual fullName
studentSchema.virtual('fullName').get(function () {
  return [this.firstName, this.middleName, this.lastName].filter(Boolean).join(' ');
});

// Prevent duplicate admission numbers within the same school (ignoring soft-deleted records)
studentSchema.index(
  { schoolId: 1, admissionNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { isDeleted: false },
  }
);

// Common query & stats indexes
studentSchema.index({ schoolId: 1, isDeleted: 1, status: 1, classId: 1, sectionId: 1 });
studentSchema.index({ schoolId: 1, isDeleted: 1, admissionDate: -1 });
studentSchema.index({ schoolId: 1, isDeleted: 1, userId: 1 });
studentSchema.index({ schoolId: 1, isDeleted: 1, linkedParentIds: 1 });

// Safe DTO exposing authorized API download paths instead of disk paths
studentSchema.methods.toSafeObject = function () {
  const id = this._id.toString();
  const fullName = [this.firstName, this.middleName, this.lastName].filter(Boolean).join(' ');

  return {
    id,
    admissionNumber: this.admissionNumber,
    fullName,
    firstName: this.firstName,
    middleName: this.middleName,
    lastName: this.lastName,
    dateOfBirth: this.dateOfBirth,
    gender: this.gender,
    bloodGroup: this.bloodGroup,
    email: this.email,
    phone: this.phone,
    address: this.address,
    city: this.city,
    state: this.state,
    postalCode: this.postalCode,
    parentName: this.parentName,
    parentEmail: this.parentEmail,
    parentPhone: this.parentPhone,
    guardianRelationship: this.guardianRelationship,
    schoolId: this.schoolId ? this.schoolId.toString() : null,
    academicSession: this.academicSession,
    classId: this.classId,
    sectionId: this.sectionId,
    rollNumber: this.rollNumber,
    admissionDate: this.admissionDate,
    status: this.status,
    profilePhoto: this.profilePhoto
      ? {
          originalName: this.profilePhoto.originalName,
          mimeType: this.profilePhoto.mimeType,
          size: this.profilePhoto.size,
          uploadedAt: this.profilePhoto.uploadedAt,
          url: `/api/students/${id}/files/${encodeURIComponent(this.profilePhoto.storedName)}`,
        }
      : null,
    documents: Array.isArray(this.documents)
      ? this.documents.map((doc) => ({
          id: doc._id ? doc._id.toString() : undefined,
          docType: doc.docType,
          originalName: doc.originalName,
          mimeType: doc.mimeType,
          size: doc.size,
          uploadedAt: doc.uploadedAt,
          url: `/api/students/${id}/files/${encodeURIComponent(doc.storedName)}`,
        }))
      : [],
    academicSessionRef: this.academicSessionRef ? this.academicSessionRef.toString() : null,
    classRef: this.classRef ? this.classRef.toString() : null,
    sectionRef: this.sectionRef ? this.sectionRef.toString() : null,
    enrollmentHistory: Array.isArray(this.enrollmentHistory) ? this.enrollmentHistory : [],
    promotionHistory: Array.isArray(this.promotionHistory) ? this.promotionHistory : [],
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const Student = mongoose.model('Student', studentSchema);

Student.CONSTANTS = Object.freeze({
  GENDERS,
  BLOOD_GROUPS,
  GUARDIAN_RELATIONSHIPS,
  STUDENT_STATUSES,
  DOCUMENT_TYPES,
});

module.exports = Student;
