const mongoose = require('mongoose');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+\d\s\-()]{7,20}$/;

const DESIGNATIONS = Object.freeze([
  'Principal',
  'Vice Principal',
  'Subject Teacher',
  'Class Teacher',
  'Accountant',
  'Librarian',
  'Receptionist',
  'Administrative Staff',
  'Support Staff',
]);

const EMPLOYMENT_TYPES = Object.freeze([
  'Full-Time',
  'Part-Time',
  'Contract',
  'Visiting',
  'Probation',
]);

const GENDERS = Object.freeze(['Male', 'Female', 'Other', 'Prefer not to say']);
const TEACHER_STATUSES = Object.freeze(['Active', 'Inactive', 'On Leave', 'Archived']);
const PAY_FREQUENCIES = Object.freeze(['Monthly', 'Annual', 'Hourly']);
const DOCUMENT_TYPES = Object.freeze([
  'resume',
  'qualification_certificate',
  'id_proof',
  'experience_letter',
  'other',
]);

const fileMetaSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    storedName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true, trim: true },
    size: { type: Number, required: true, min: 1 },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    docType: { type: String, enum: DOCUMENT_TYPES, default: 'other', required: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    storedName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true, trim: true },
    size: { type: Number, required: true, min: 1 },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const assignedClassSchema = new mongoose.Schema(
  {
    classId: { type: String, required: true, trim: true, maxlength: 50 },
    sectionId: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
    isClassTeacher: { type: Boolean, default: false },
    academicSession: { type: String, trim: true, default: '2026-2027' },
  },
  { _id: false }
);

const assignedSubjectSchema = new mongoose.Schema(
  {
    subjectName: { type: String, required: true, trim: true, maxlength: 80 },
    classId: { type: String, required: true, trim: true, maxlength: 50 },
    sectionId: { type: String, trim: true, uppercase: true, maxlength: 20, default: '' },
  },
  { _id: false }
);

const salarySchema = new mongoose.Schema(
  {
    amount: { type: Number, min: [0, 'Salary cannot be negative'], default: 0 },
    currency: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'INR' },
    payFrequency: { type: String, enum: PAY_FREQUENCIES, default: 'Monthly' },
  },
  { _id: false }
);

const teacherSchema = new mongoose.Schema(
  {
    employeeId: {
      type: String,
      required: [true, 'Employee ID is required'],
      trim: true,
      uppercase: true,
      minlength: [2, 'Employee ID must be at least 2 characters'],
      maxlength: [40, 'Employee ID cannot exceed 40 characters'],
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    // Personal Information
    firstName: {
      type: String,
      required: [true, 'First name is required'],
      trim: true,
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
      maxlength: [60, 'Last name cannot exceed 60 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      trim: true,
      lowercase: true,
      maxlength: [150, 'Email cannot exceed 150 characters'],
      validate: {
        validator: (value) => EMAIL_REGEX.test(value),
        message: 'Please provide a valid email address',
      },
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      validate: {
        validator: (value) => PHONE_REGEX.test(value),
        message: 'Please provide a valid phone number',
      },
    },
    gender: {
      type: String,
      enum: { values: GENDERS, message: 'Invalid gender value' },
      default: 'Prefer not to say',
    },
    dateOfBirth: {
      type: Date,
      default: null,
      validate: {
        validator(value) {
          if (!value) return true;
          return value instanceof Date && !Number.isNaN(value.getTime()) && value < new Date();
        },
        message: 'Date of birth must be a valid date in the past',
      },
    },
    address: { type: String, trim: true, maxlength: 250, default: '' },
    city: { type: String, trim: true, maxlength: 80, default: '' },
    state: { type: String, trim: true, maxlength: 80, default: '' },
    postalCode: { type: String, trim: true, maxlength: 20, default: '' },

    // Qualification & Employment
    qualification: {
      type: String,
      required: [true, 'Qualification is required'],
      trim: true,
      maxlength: [150, 'Qualification cannot exceed 150 characters'],
    },
    specialization: {
      type: String,
      trim: true,
      maxlength: [120, 'Specialization cannot exceed 120 characters'],
      default: '',
    },
    experienceYears: {
      type: Number,
      min: [0, 'Experience years cannot be negative'],
      max: [60, 'Experience years seems invalid'],
      default: 0,
    },
    joiningDate: {
      type: Date,
      required: [true, 'Joining date is required'],
      default: Date.now,
    },
    employmentType: {
      type: String,
      enum: { values: EMPLOYMENT_TYPES, message: 'Invalid employment type' },
      default: 'Full-Time',
    },
    designation: {
      type: String,
      required: [true, 'Designation is required'],
      enum: { values: DESIGNATIONS, message: 'Invalid staff designation' },
    },
    department: {
      type: String,
      required: [true, 'Department is required'],
      trim: true,
      maxlength: [80, 'Department cannot exceed 80 characters'],
    },

    // Restricted private employment data (excluded from queries unless explicitly selected)
    salary: {
      type: salarySchema,
      default: null,
      select: false,
    },

    // Teaching Assignments
    assignedClasses: {
      type: [assignedClassSchema],
      default: [],
    },
    assignedSubjects: {
      type: [assignedSubjectSchema],
      default: [],
    },

    // Multi-school isolation
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },

    // Files (metadata only; files live safely on disk outside MongoDB)
    profilePhoto: { type: fileMetaSchema, default: null },
    documents: { type: [documentSchema], default: [] },

    // Status & Archiving
    status: {
      type: String,
      enum: { values: TEACHER_STATUSES, message: 'Invalid status' },
      default: 'Active',
    },
    isArchived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Audit
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        delete ret.salary;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform(doc, ret) {
        delete ret.salary;
        delete ret.__v;
        return ret;
      },
    },
  }
);

teacherSchema.virtual('fullName').get(function () {
  return [this.firstName, this.middleName, this.lastName].filter(Boolean).join(' ');
});

// Employee ID must be unique within each school
teacherSchema.index({ schoolId: 1, employeeId: 1 }, { unique: true });
teacherSchema.index({ schoolId: 1, isArchived: 1, status: 1, designation: 1, department: 1 });
teacherSchema.index({ schoolId: 1, joiningDate: -1 });
teacherSchema.index({ userId: 1 }, { sparse: true });

teacherSchema.methods.toSafeObject = function ({ includeSalary = false } = {}) {
  const id = this._id.toString();
  const fullName = [this.firstName, this.middleName, this.lastName].filter(Boolean).join(' ');

  const obj = {
    id,
    employeeId: this.employeeId,
    userId: this.userId ? this.userId.toString() : null,
    fullName,
    firstName: this.firstName,
    middleName: this.middleName,
    lastName: this.lastName,
    email: this.email,
    phone: this.phone,
    gender: this.gender,
    dateOfBirth: this.dateOfBirth,
    address: this.address,
    city: this.city,
    state: this.state,
    postalCode: this.postalCode,
    qualification: this.qualification,
    specialization: this.specialization,
    experienceYears: this.experienceYears,
    joiningDate: this.joiningDate,
    employmentType: this.employmentType,
    designation: this.designation,
    department: this.department,
    assignedClasses: Array.isArray(this.assignedClasses) ? this.assignedClasses : [],
    assignedSubjects: Array.isArray(this.assignedSubjects) ? this.assignedSubjects : [],
    schoolId: this.schoolId ? this.schoolId.toString() : null,
    status: this.status,
    isArchived: this.isArchived,
    archivedAt: this.archivedAt,
    profilePhoto: this.profilePhoto
      ? {
          originalName: this.profilePhoto.originalName,
          mimeType: this.profilePhoto.mimeType,
          size: this.profilePhoto.size,
          uploadedAt: this.profilePhoto.uploadedAt,
          url: `/api/teachers/${id}/files/${encodeURIComponent(this.profilePhoto.storedName)}`,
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
          url: `/api/teachers/${id}/files/${encodeURIComponent(doc.storedName)}`,
        }))
      : [],
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };

  if (includeSalary && this.salary) {
    obj.salary = {
      amount: this.salary.amount,
      currency: this.salary.currency,
      payFrequency: this.salary.payFrequency,
    };
  }

  return obj;
};

const Teacher = mongoose.model('Teacher', teacherSchema);

Teacher.CONSTANTS = Object.freeze({
  DESIGNATIONS,
  EMPLOYMENT_TYPES,
  GENDERS,
  TEACHER_STATUSES,
  PAY_FREQUENCIES,
  DOCUMENT_TYPES,
});

module.exports = Teacher;
