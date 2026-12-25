const mongoose = require('mongoose');

const ASSIGNMENT_STATUSES = Object.freeze(['active', 'inactive']);

const teacherAssignmentSchema = new mongoose.Schema(
  {
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
      required: [true, 'teacherId is required'],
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
      index: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
      index: true,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'academicSessionId is required'],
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
    isClassTeacher: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: { values: ASSIGNMENT_STATUSES, message: 'Status must be active or inactive' },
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

// Prevent duplicate active teacher assignments for the same scope
teacherAssignmentSchema.index(
  { schoolId: 1, academicSessionId: 1, teacherId: 1, classId: 1, sectionId: 1, subjectId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'active' },
  }
);

// Prevent conflicting active class teachers for the same class/section in a session
teacherAssignmentSchema.index(
  { schoolId: 1, academicSessionId: 1, classId: 1, sectionId: 1 },
  {
    unique: true,
    partialFilterExpression: { isClassTeacher: true, status: 'active' },
  }
);

const TeacherAssignment = mongoose.model('TeacherAssignment', teacherAssignmentSchema);
TeacherAssignment.STATUSES = ASSIGNMENT_STATUSES;

module.exports = TeacherAssignment;
