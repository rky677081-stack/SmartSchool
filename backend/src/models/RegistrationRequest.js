const mongoose = require('mongoose');

const REGISTRATION_TYPES = Object.freeze(['STUDENT', 'PARENT', 'TEACHER']);
const REQUEST_STATUSES = Object.freeze(['PENDING', 'APPROVED', 'REJECTED']);

const historyEntrySchema = new mongoose.Schema(
  {
    status: { type: String, enum: REQUEST_STATUSES, required: true },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const registrationRequestSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'userId is required'],
      unique: true,
      index: true,
    },
    registrationType: {
      type: String,
      required: [true, 'registrationType is required'],
      enum: { values: REGISTRATION_TYPES, message: 'Invalid registration type' },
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
    linkedRecordId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      refPath: 'linkedRecordModel',
    },
    linkedRecordModel: {
      type: String,
      enum: ['Student', 'Teacher', null],
      default: null,
    },
    registrationCodeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RegistrationCode',
      default: null,
    },
    metadata: {
      mobileNumber: { type: String, trim: true, maxlength: 25, default: '' },
      admissionNumber: { type: String, trim: true, uppercase: true, maxlength: 40, default: '' },
      employeeId: { type: String, trim: true, uppercase: true, maxlength: 40, default: '' },
      relationship: { type: String, trim: true, maxlength: 30, default: '' },
      qualification: { type: String, trim: true, maxlength: 120, default: '' },
      department: { type: String, trim: true, maxlength: 120, default: '' },
      childInviteVerified: { type: Boolean, default: false },
      termsAcceptedAt: { type: Date, default: null },
    },
    status: {
      type: String,
      enum: { values: REQUEST_STATUSES, message: 'Invalid request status' },
      default: 'PENDING',
      index: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    history: {
      type: [historyEntrySchema],
      default: [],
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

registrationRequestSchema.index({ schoolId: 1, status: 1, registrationType: 1, createdAt: -1 });

const RegistrationRequest = mongoose.model('RegistrationRequest', registrationRequestSchema);
RegistrationRequest.TYPES = REGISTRATION_TYPES;
RegistrationRequest.STATUSES = REQUEST_STATUSES;

module.exports = RegistrationRequest;
