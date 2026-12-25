const fs = require('fs');
const mongoose = require('mongoose');
const Student = require('../models/Student');
const { ROLES } = require('../constants/roles');
const {
  normalizeSchoolId,
  isValidSchoolId,
  INVALID_SCHOOL_ID_MESSAGE,
} = require('../utils/validators');
const {
  sanitizeOriginalName,
  resolveSafeFilePath,
  safeDeleteFile,
  cleanupUploadedFiles,
} = require('../middleware/uploadMiddleware');

const ALLOWED_SORT_FIELDS = new Set([
  'createdAt',
  'admissionDate',
  'firstName',
  'lastName',
  'admissionNumber',
  'classId',
  'status',
]);

const MUTABLE_FIELDS = [
  'admissionNumber',
  'firstName',
  'middleName',
  'lastName',
  'dateOfBirth',
  'gender',
  'bloodGroup',
  'email',
  'phone',
  'address',
  'city',
  'state',
  'postalCode',
  'parentName',
  'parentEmail',
  'parentPhone',
  'guardianRelationship',
  'academicSession',
  'classId',
  'sectionId',
  'rollNumber',
  'admissionDate',
  'status',
];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

/**
 * Builds the strict MongoDB filter enforcing school-level and role-level authorization.
 * Never trusts schoolId supplied by non-SUPER_ADMIN clients.
 */
function buildAccessFilter(user, querySchoolId = null) {
  const filter = { isDeleted: false };

  if (user.role === ROLES.SUPER_ADMIN) {
    if (querySchoolId !== null && String(querySchoolId).trim() !== '') {
      const normalized = normalizeSchoolId(querySchoolId);
      if (!isValidSchoolId(normalized)) {
        return { filter: null, error: INVALID_SCHOOL_ID_MESSAGE, status: 400 };
      }
      filter.schoolId = normalized;
    }
    return { filter, error: null, status: 200 };
  }

  if (!user.schoolId) {
    return {
      filter: null,
      error: 'Your account is not assigned to a school.',
      status: 403,
    };
  }

  filter.schoolId = normalizeSchoolId(user.schoolId);

  if (user.role === ROLES.SCHOOL_ADMIN) {
    return { filter, error: null };
  }

  if (user.role === ROLES.TEACHER) {
    // Only allow students in classes assigned to this teacher (safe empty fallback until Part 5+)
    const assignedClasses = Array.isArray(user.assignedClasses) ? user.assignedClasses : [];
    if (!assignedClasses.length) {
      filter._id = null; // Returns 0 records cleanly instead of leaking unassigned classes
      return { filter, error: null };
    }
    filter.$or = assignedClasses.map((entry) => {
      const cond = { classId: entry.classId };
      if (entry.sectionId) cond.sectionId = entry.sectionId;
      return cond;
    });
    return { filter, error: null };
  }

  if (user.role === ROLES.STUDENT) {
    filter.userId = user._id;
    return { filter, error: null };
  }

  if (user.role === ROLES.PARENT) {
    filter.linkedParentIds = user._id;
    return { filter, error: null };
  }

  return { filter: null, error: 'Unauthorized role.' };
}

function buildUploadedMetadata(filesObj) {
  let profilePhoto = null;
  const documents = [];

  if (!filesObj || typeof filesObj !== 'object') {
    return { profilePhoto, documents };
  }

  if (filesObj.profilePhoto && filesObj.profilePhoto[0]) {
    const f = filesObj.profilePhoto[0];
    profilePhoto = {
      originalName: sanitizeOriginalName(f.originalname),
      storedName: f.filename,
      mimeType: f.mimetype,
      size: f.size,
      uploadedAt: new Date(),
    };
  }

  const mappedDocFields = [
    ['birthCertificate', 'birth_certificate'],
    ['previousSchoolCertificate', 'previous_school_certificate'],
    ['otherDocuments', 'other'],
  ];

  mappedDocFields.forEach(([fieldName, docType]) => {
    const list = Array.isArray(filesObj[fieldName]) ? filesObj[fieldName] : [];
    list.forEach((f) => {
      documents.push({
        docType,
        originalName: sanitizeOriginalName(f.originalname),
        storedName: f.filename,
        mimeType: f.mimetype,
        size: f.size,
        uploadedAt: new Date(),
      });
    });
  });

  return { profilePhoto, documents };
}

function pickStudentFields(body) {
  const result = {};
  MUTABLE_FIELDS.forEach((key) => {
    if (body && Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined) {
      result[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
    }
  });
  return result;
}

function formatValidationError(err) {
  if (err && err.code === 11000) {
    return {
      status: 409,
      message: 'A student with this admission number already exists in this school.',
    };
  }

  if (err && err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => e.message);
    return {
      status: 400,
      message: errors[0] || 'Validation failed.',
      errors,
    };
  }

  return null;
}

/**
 * POST /api/students
 * Creates a new student admission (SUPER_ADMIN or SCHOOL_ADMIN).
 */
async function createStudent(req, res, next) {
  try {
    const payload = pickStudentFields(req.body);

    // Enforce schoolId strictly on the backend
    let targetSchoolId = null;
    if (req.user.role === ROLES.SUPER_ADMIN) {
      const requested = req.body && req.body.schoolId ? String(req.body.schoolId).trim() : '';
      const normalizedRequested = normalizeSchoolId(requested);
      if (!isValidSchoolId(normalizedRequested)) {
        cleanupUploadedFiles(req.files);
        return res.status(400).json({
          success: false,
          message: INVALID_SCHOOL_ID_MESSAGE,
        });
      }
      targetSchoolId = normalizedRequested;
    } else {
      if (!req.user.schoolId) {
        cleanupUploadedFiles(req.files);
        return res.status(403).json({
          success: false,
          message: 'Your account is not assigned to a school.',
        });
      }
      targetSchoolId = normalizeSchoolId(req.user.schoolId);
    }

    const { profilePhoto, documents } = buildUploadedMetadata(req.files);

    const student = await Student.create({
      ...payload,
      schoolId: targetSchoolId,
      profilePhoto,
      documents,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    return res.status(201).json({
      success: true,
      message: 'Student admitted successfully.',
      student: student.toSafeObject(),
    });
  } catch (err) {
    cleanupUploadedFiles(req.files);
    const formatted = formatValidationError(err);
    if (formatted) {
      return res.status(formatted.status).json({
        success: false,
        message: formatted.message,
        errors: formatted.errors,
      });
    }
    return next(err);
  }
}

/**
 * GET /api/students/stats
 * Computes real student statistics from MongoDB Atlas (never hardcoded).
 */
async function getStudentStats(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user, req.query.schoolId);
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [facetResult] = await Student.aggregate([
      { $match: filter },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalStudents: { $sum: 1 },
                activeStudents: {
                  $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] },
                },
                inactiveStudents: {
                  $sum: { $cond: [{ $ne: ['$status', 'Active'] }, 1, 0] },
                },
                newAdmissions: {
                  $sum: { $cond: [{ $gte: ['$admissionDate', thirtyDaysAgo] }, 1, 0] },
                },
              },
            },
          ],
          classWiseCounts: [
            {
              $group: {
                _id: '$classId',
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            {
              $project: {
                _id: 0,
                classId: '$_id',
                count: 1,
              },
            },
          ],
          statusBreakdown: [
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
              },
            },
            {
              $project: {
                _id: 0,
                status: '$_id',
                count: 1,
              },
            },
          ],
        },
      },
    ]);

    const summary = (facetResult && facetResult.totals && facetResult.totals[0]) || {
      totalStudents: 0,
      activeStudents: 0,
      inactiveStudents: 0,
      newAdmissions: 0,
    };

    return res.status(200).json({
      success: true,
      stats: {
        totalStudents: summary.totalStudents,
        activeStudents: summary.activeStudents,
        inactiveStudents: summary.inactiveStudents,
        newAdmissions: summary.newAdmissions,
        classWiseCounts: (facetResult && facetResult.classWiseCounts) || [],
        statusBreakdown: (facetResult && facetResult.statusBreakdown) || [],
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/students
 * Lists students with strict RBAC/school isolation, search, filters, sorting, and pagination.
 */
async function getStudents(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user, req.query.schoolId);
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    // Optional filters
    if (req.query.classId && String(req.query.classId).trim()) {
      filter.classId = String(req.query.classId).trim();
    }
    if (req.query.sectionId && String(req.query.sectionId).trim()) {
      filter.sectionId = String(req.query.sectionId).trim().toUpperCase();
    }
    if (req.query.status && Student.CONSTANTS.STUDENT_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.academicSession && String(req.query.academicSession).trim()) {
      filter.academicSession = String(req.query.academicSession).trim();
    }
    if (req.query.gender && Student.CONSTANTS.GENDERS.includes(req.query.gender)) {
      filter.gender = req.query.gender;
    }

    // Search by name, admission number, email, parent name, or parent phone
    const q = req.query.q ? String(req.query.q).trim() : '';
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      const searchConditions = [
        { firstName: rx },
        { middleName: rx },
        { lastName: rx },
        { admissionNumber: rx },
        { email: rx },
        { parentName: rx },
        { parentPhone: rx },
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchConditions }];
        delete filter.$or;
      } else {
        filter.$or = searchConditions;
      }
    }

    // Pagination
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    // Sorting (strictly allowlisted)
    const sortBy = ALLOWED_SORT_FIELDS.has(req.query.sortBy) ? req.query.sortBy : 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

    const [total, students] = await Promise.all([
      Student.countDocuments(filter),
      Student.find(filter)
        .sort({ [sortBy]: sortOrder })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      students: students.map((s) => s.toSafeObject()),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasNextPage: skip + students.length < total,
        hasPrevPage: page > 1,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/students/:id
 * Returns a single student record if authorized.
 */
async function getStudentById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid student ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user);
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const student = await Student.findOne(filter);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found or you do not have permission to view this record.',
      });
    }

    return res.status(200).json({
      success: true,
      student: student.toSafeObject(),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/students/:id
 * Updates student details and optionally replaces profile photo / adds documents.
 */
async function updateStudent(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      cleanupUploadedFiles(req.files);
      return res.status(400).json({ success: false, message: 'Invalid student ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user);
    if (error) {
      cleanupUploadedFiles(req.files);
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const student = await Student.findOne(filter);

    if (!student) {
      cleanupUploadedFiles(req.files);
      return res.status(404).json({
        success: false,
        message: 'Student not found or access denied.',
      });
    }

    // Apply only allowlisted mutable fields (schoolId and isDeleted cannot be tampered with)
    const updates = pickStudentFields(req.body);
    Object.assign(student, updates);

    const { profilePhoto, documents } = buildUploadedMetadata(req.files);
    const oldPhotoStoredName = profilePhoto && student.profilePhoto ? student.profilePhoto.storedName : null;

    if (profilePhoto) {
      student.profilePhoto = profilePhoto;
    }

    if (documents.length > 0) {
      student.documents.push(...documents);
    }

    student.updatedBy = req.user._id;
    await student.save();

    if (oldPhotoStoredName) {
      safeDeleteFile(oldPhotoStoredName);
    }

    return res.status(200).json({
      success: true,
      message: 'Student record updated successfully.',
      student: student.toSafeObject(),
    });
  } catch (err) {
    cleanupUploadedFiles(req.files);
    const formatted = formatValidationError(err);
    if (formatted) {
      return res.status(formatted.status).json({
        success: false,
        message: formatted.message,
        errors: formatted.errors,
      });
    }
    return next(err);
  }
}

/**
 * PATCH /api/students/:id/status
 * Updates a student's status cleanly.
 */
async function updateStudentStatus(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid student ID format.' });
    }

    const status = req.body && req.body.status ? String(req.body.status).trim() : '';
    if (!Student.CONSTANTS.STUDENT_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be one of: ' + Student.CONSTANTS.STUDENT_STATUSES.join(', '),
      });
    }

    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user);
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const student = await Student.findOne(filter);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found or access denied.' });
    }

    student.status = status;
    student.updatedBy = req.user._id;
    await student.save();

    return res.status(200).json({
      success: true,
      message: `Student status updated to ${status}.`,
      student: student.toSafeObject(),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/students/:id/promote
 * Promotion preparation: updates academic placement and records promotion history.
 */
async function promoteStudent(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid student ID format.' });
    }

    const toSession = req.body && typeof req.body.toSession === 'string' ? req.body.toSession.trim() : '';
    const toClass = req.body && typeof req.body.toClass === 'string' ? req.body.toClass.trim() : '';
    const toSection = req.body && typeof req.body.toSection === 'string' ? req.body.toSection.trim().toUpperCase() : '';
    const rollNumber = req.body && typeof req.body.rollNumber === 'string' ? req.body.rollNumber.trim() : '';

    if (!/^\d{4}-\d{4}$/.test(toSession) || !toClass || !toSection) {
      return res.status(400).json({
        success: false,
        message: 'Target academic session (YYYY-YYYY), class, and section are required.',
      });
    }

    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user);
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const student = await Student.findOne(filter);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found or access denied.' });
    }

    student.promotionHistory.push({
      fromSession: student.academicSession,
      fromClass: student.classId,
      fromSection: student.sectionId,
      toSession,
      toClass,
      toSection,
      promotedAt: new Date(),
      promotedBy: req.user._id,
    });

    student.academicSession = toSession;
    student.classId = toClass;
    student.sectionId = toSection;
    if (rollNumber) student.rollNumber = rollNumber;
    student.updatedBy = req.user._id;
    await student.save();

    return res.status(200).json({
      success: true,
      message: `Student promoted to ${toClass} - Section ${toSection} (${toSession}).`,
      student: student.toSafeObject(),
    });
  } catch (err) {
    const formatted = formatValidationError(err);
    if (formatted) {
      return res.status(formatted.status).json({ success: false, message: formatted.message });
    }
    return next(err);
  }
}

/**
 * DELETE /api/students/:id
 * Soft-deletes a student record (preserves audit trail).
 */
async function deleteStudent(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid student ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user);
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const student = await Student.findOne(filter);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found or access denied.',
      });
    }

    student.isDeleted = true;
    student.status = 'Inactive';
    student.deletedAt = new Date();
    student.deletedBy = req.user._id;
    student.updatedBy = req.user._id;
    await student.save();

    return res.status(200).json({
      success: true,
      message: 'Student record deleted safely (soft delete).',
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/students/:id/files/:storedName
 * Authorized download/preview for student photos and documents.
 */
async function downloadStudentFile(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid student ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user);
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const student = await Student.findOne(filter);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found or access denied.' });
    }

    const storedName = req.params.storedName;
    const isPhoto = student.profilePhoto && student.profilePhoto.storedName === storedName;
    const matchedDoc = Array.isArray(student.documents)
      ? student.documents.find((d) => d.storedName === storedName)
      : null;

    if (!isPhoto && !matchedDoc) {
      return res.status(404).json({ success: false, message: 'File not found.' });
    }

    const filePath = resolveSafeFilePath(storedName);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Stored file is unavailable.' });
    }

    const meta = isPhoto ? student.profilePhoto : matchedDoc;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', meta.mimeType);
    const disposition = isPhoto ? 'inline' : 'attachment';
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${sanitizeOriginalName(meta.originalName)}"`
    );

    return fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/students/:id/documents/:docId
 * Removes a supporting document metadata entry and deletes its disk file.
 */
async function deleteStudentDocument(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id) || !isValidObjectId(req.params.docId)) {
      return res.status(400).json({ success: false, message: 'Invalid ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildAccessFilter(req.user);
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const student = await Student.findOne(filter);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found or access denied.' });
    }

    const doc = student.documents.id(req.params.docId);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }

    const storedName = doc.storedName;
    doc.deleteOne();
    student.updatedBy = req.user._id;
    await student.save();

    safeDeleteFile(storedName);

    return res.status(200).json({
      success: true,
      message: 'Document removed successfully.',
      student: student.toSafeObject(),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createStudent,
  getStudentStats,
  getStudents,
  getStudentById,
  updateStudent,
  updateStudentStatus,
  promoteStudent,
  deleteStudent,
  downloadStudentFile,
  deleteStudentDocument,
  buildAccessFilter,
};
