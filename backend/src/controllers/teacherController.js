const crypto = require('crypto');
const fs = require('fs');
const mongoose = require('mongoose');
const Teacher = require('../models/Teacher');
const User = require('../models/User');
const { ROLES } = require('../constants/roles');
const {
  normalizeSchoolId,
  isValidSchoolId,
  INVALID_SCHOOL_ID_MESSAGE,
} = require('../utils/validators');
const {
  isEmailConfigured,
  getMissingSmtpVars,
  sendPasswordResetEmail,
} = require('../utils/email');
const {
  sanitizeOriginalName,
  resolveSafeTeacherFilePath,
  safeDeleteTeacherFile,
  cleanupTeacherUploads,
} = require('../middleware/teacherUploadMiddleware');

const ALLOWED_SORT_FIELDS = new Set([
  'createdAt',
  'joiningDate',
  'firstName',
  'lastName',
  'employeeId',
  'designation',
  'department',
  'status',
]);

const MUTABLE_FIELDS = [
  'firstName',
  'middleName',
  'lastName',
  'email',
  'phone',
  'gender',
  'dateOfBirth',
  'address',
  'city',
  'state',
  'postalCode',
  'qualification',
  'specialization',
  'experienceYears',
  'joiningDate',
  'employmentType',
  'designation',
  'department',
  'status',
];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

function canViewSalary(user) {
  return Boolean(user && (user.role === ROLES.SUPER_ADMIN || user.role === ROLES.SCHOOL_ADMIN));
}

function buildTeacherAccessFilter(user, { querySchoolId = null, includeArchived = false } = {}) {
  const filter = includeArchived ? {} : { isArchived: false };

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
    return { filter: null, error: 'Your account is not assigned to a school.', status: 403 };
  }

  filter.schoolId = normalizeSchoolId(user.schoolId);

  if (user.role === ROLES.SCHOOL_ADMIN) {
    return { filter, error: null };
  }

  if (user.role === ROLES.TEACHER) {
    // Teachers can only read their own linked staff profile
    filter.userId = user._id;
    return { filter, error: null };
  }

  return { filter: null, error: 'Access denied.' };
}

function parseSalaryInput(body) {
  if (!body || typeof body !== 'object') return undefined;

  if (body.salary && typeof body.salary === 'object') {
    const amount = Number(body.salary.amount);
    if (!Number.isFinite(amount) || amount < 0) return undefined;
    return {
      amount,
      currency: String(body.salary.currency || 'INR').trim().toUpperCase(),
      payFrequency: Teacher.CONSTANTS.PAY_FREQUENCIES.includes(body.salary.payFrequency)
        ? body.salary.payFrequency
        : 'Monthly',
    };
  }

  if (body.salaryAmount !== undefined && String(body.salaryAmount).trim() !== '') {
    const amount = Number(body.salaryAmount);
    if (!Number.isFinite(amount) || amount < 0) return undefined;
    return {
      amount,
      currency: String(body.salaryCurrency || 'INR').trim().toUpperCase(),
      payFrequency: Teacher.CONSTANTS.PAY_FREQUENCIES.includes(body.salaryFrequency)
        ? body.salaryFrequency
        : 'Monthly',
    };
  }

  return undefined;
}

function pickTeacherFields(body, includeEmployeeId = false) {
  const result = {};
  const fields = includeEmployeeId ? ['employeeId', ...MUTABLE_FIELDS] : MUTABLE_FIELDS;

  fields.forEach((key) => {
    if (body && Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined) {
      if (key === 'experienceYears') {
        const n = Number(body[key]);
        if (Number.isFinite(n)) result[key] = n;
      } else if (key === 'dateOfBirth' && body[key] === '') {
        result[key] = null;
      } else {
        result[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
      }
    }
  });

  return result;
}

function buildUploadedMetadata(filesObj) {
  let profilePhoto = null;
  const documents = [];

  if (!filesObj || typeof filesObj !== 'object') return { profilePhoto, documents };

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

  const docMap = [
    ['resume', 'resume'],
    ['qualificationCertificate', 'qualification_certificate'],
    ['idProof', 'id_proof'],
    ['otherDocuments', 'other'],
  ];

  docMap.forEach(([fieldName, docType]) => {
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

function formatError(err) {
  if (err && err.code === 11000) {
    return { status: 409, message: 'A staff member with this employee ID already exists in this school.' };
  }
  if (err && err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => e.message);
    return { status: 400, message: errors[0] || 'Validation failed.', errors };
  }
  return null;
}

/**
 * Safely creates a linked User account with ROLES.TEACHER (never grants admin privileges!).
 * Uses a random unguessable initial password hash and a single-use password setup token.
 * Never returns plaintext passwords or sends passwords via email.
 */
async function provisionTeacherAccount(teacher) {
  const existingUser = await User.findOne({ email: teacher.email });
  if (existingUser) {
    return {
      created: false,
      status: 'email_exists',
      message: 'A user account with this email already exists; no duplicate account was created.',
    };
  }

  // Random 32-byte placeholder password (immediately hashed by bcrypt in User pre-save hook)
  const unusableTempPassword = `T!${crypto.randomBytes(24).toString('hex')}9a`;

  const user = new User({
    fullName: [teacher.firstName, teacher.middleName, teacher.lastName].filter(Boolean).join(' '),
    email: teacher.email,
    password: unusableTempPassword,
    role: ROLES.TEACHER, // Never auto-grants SUPER_ADMIN or SCHOOL_ADMIN
    schoolId: teacher.schoolId,
    isActive: teacher.status !== 'Archived' && teacher.status !== 'Inactive',
    isEmailVerified: false,
    assignedClasses: (teacher.assignedClasses || []).map((c) => ({
      classId: c.classId,
      sectionId: c.sectionId,
      isClassTeacher: Boolean(c.isClassTeacher),
    })),
  });

  teacher.userId = user._id;

  if (!isEmailConfigured()) {
    await user.save();
    return {
      created: true,
      userId: user._id.toString(),
      status: 'created_email_not_configured',
      message:
        'Teacher account created safely (no password exposed). SMTP is not configured, so no setup email was sent. Missing: ' +
        getMissingSmtpVars().join(', '),
    };
  }

  const { rawToken, expiresMinutes } = user.createPasswordResetToken();
  await user.save();

  const frontendUrl = (process.env.FRONTEND_URL || 'http://127.0.0.1:5500').replace(/\/$/, '');
  const resetUrl = `${frontendUrl}/login.html?resetToken=${encodeURIComponent(rawToken)}`;

  try {
    await sendPasswordResetEmail({
      to: user.email,
      fullName: user.fullName,
      resetUrl,
      expiresMinutes,
    });
    return {
      created: true,
      userId: user._id.toString(),
      status: 'invitation_sent',
      message: 'Teacher account created and password setup link sent by email.',
    };
  } catch (emailErr) {
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    await user.save({ validateBeforeSave: false });
    console.error('Teacher account setup email failed:', emailErr.message);
    return {
      created: true,
      userId: user._id.toString(),
      status: 'created_email_failed',
      message: 'Teacher account created, but the setup email could not be sent right now.',
    };
  }
}

/**
 * POST /api/teachers
 */
async function createTeacher(req, res, next) {
  try {
    const payload = pickTeacherFields(req.body, true);

    let targetSchoolId = null;
    if (req.user.role === ROLES.SUPER_ADMIN) {
      const requested = req.body && req.body.schoolId ? String(req.body.schoolId).trim() : '';
      const normalizedRequested = normalizeSchoolId(requested);
      if (!isValidSchoolId(normalizedRequested)) {
        cleanupTeacherUploads(req.files);
        return res.status(400).json({
          success: false,
          message: INVALID_SCHOOL_ID_MESSAGE,
        });
      }
      targetSchoolId = normalizedRequested;
    } else {
      if (!req.user.schoolId) {
        cleanupTeacherUploads(req.files);
        return res.status(403).json({ success: false, message: 'Your account is not assigned to a school.' });
      }
      targetSchoolId = normalizeSchoolId(req.user.schoolId);
    }

    const { profilePhoto, documents } = buildUploadedMetadata(req.files);
    const salary = parseSalaryInput(req.body);

    const teacher = new Teacher({
      ...payload,
      schoolId: targetSchoolId,
      salary: salary || null,
      profilePhoto,
      documents,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    // Validate teacher before optionally creating a linked User account
    await teacher.validate();

    // Check duplicate employeeId early so we don't orphan a User account
    const dup = await Teacher.findOne({ schoolId: targetSchoolId, employeeId: teacher.employeeId }).select('_id');
    if (dup) {
      cleanupTeacherUploads(req.files);
      return res.status(409).json({
        success: false,
        message: 'A staff member with this employee ID already exists in this school.',
      });
    }

    let accountSetup = null;
    const wantsAccount =
      req.body && (req.body.createAccount === true || req.body.createAccount === 'true');

    if (wantsAccount) {
      accountSetup = await provisionTeacherAccount(teacher);
    }

    await teacher.save();

    return res.status(201).json({
      success: true,
      message: 'Teacher / staff record created successfully.',
      teacher: teacher.toSafeObject({ includeSalary: canViewSalary(req.user) }),
      accountSetup,
    });
  } catch (err) {
    cleanupTeacherUploads(req.files);
    const formatted = formatError(err);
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
 * GET /api/teachers/stats
 */
async function getTeacherStats(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, {
      querySchoolId: req.query.schoolId,
      includeArchived: false,
    });
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [facet] = await Teacher.aggregate([
      { $match: filter },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalTeachers: { $sum: 1 },
                activeTeachers: {
                  $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] },
                },
                inactiveTeachers: {
                  $sum: { $cond: [{ $ne: ['$status', 'Active'] }, 1, 0] },
                },
                newTeachers: {
                  $sum: { $cond: [{ $gte: ['$joiningDate', thirtyDaysAgo] }, 1, 0] },
                },
              },
            },
          ],
          byDesignation: [
            { $group: { _id: '$designation', count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
            { $project: { _id: 0, designation: '$_id', count: 1 } },
          ],
          byDepartment: [
            { $group: { _id: '$department', count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
            { $project: { _id: 0, department: '$_id', count: 1 } },
          ],
        },
      },
    ]);

    const summary = (facet && facet.totals && facet.totals[0]) || {
      totalTeachers: 0,
      activeTeachers: 0,
      inactiveTeachers: 0,
      newTeachers: 0,
    };

    return res.status(200).json({
      success: true,
      stats: {
        totalTeachers: summary.totalTeachers,
        activeTeachers: summary.activeTeachers,
        inactiveTeachers: summary.inactiveTeachers,
        newTeachers: summary.newTeachers,
        byDesignation: (facet && facet.byDesignation) || [],
        byDepartment: (facet && facet.byDepartment) || [],
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/teachers
 */
async function getTeachers(req, res, next) {
  try {
    const includeArchived = req.query.includeArchived === 'true' && canViewSalary(req.user);
    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, {
      querySchoolId: req.query.schoolId,
      includeArchived,
    });
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    if (req.query.designation && Teacher.CONSTANTS.DESIGNATIONS.includes(req.query.designation)) {
      filter.designation = req.query.designation;
    }
    if (req.query.department && String(req.query.department).trim()) {
      filter.department = new RegExp(`^${escapeRegex(String(req.query.department).trim())}$`, 'i');
    }
    if (req.query.status && Teacher.CONSTANTS.TEACHER_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.employmentType && Teacher.CONSTANTS.EMPLOYMENT_TYPES.includes(req.query.employmentType)) {
      filter.employmentType = req.query.employmentType;
    }

    const q = req.query.q ? String(req.query.q).trim() : '';
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { firstName: rx },
        { middleName: rx },
        { lastName: rx },
        { employeeId: rx },
        { email: rx },
        { department: rx },
        { specialization: rx },
      ];
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const sortBy = ALLOWED_SORT_FIELDS.has(req.query.sortBy) ? req.query.sortBy : 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;
    const includeSalary = canViewSalary(req.user);

    const query = Teacher.find(filter)
      .sort({ [sortBy]: sortOrder })
      .skip(skip)
      .limit(limit);

    if (includeSalary) {
      query.select('+salary');
    }

    const [total, teachers] = await Promise.all([Teacher.countDocuments(filter), query]);

    return res.status(200).json({
      success: true,
      teachers: teachers.map((t) => t.toSafeObject({ includeSalary })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasNextPage: skip + teachers.length < total,
        hasPrevPage: page > 1,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/teachers/:id
 */
async function getTeacherById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid teacher ID format.' });
    }

    const includeSalary = canViewSalary(req.user);
    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, {
      includeArchived: includeSalary,
    });
    if (error) {
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const query = Teacher.findOne(filter);
    if (includeSalary) query.select('+salary');

    const teacher = await query;
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Staff member not found or access denied.' });
    }

    return res.status(200).json({
      success: true,
      teacher: teacher.toSafeObject({ includeSalary }),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/teachers/:id
 * Blocks unauthorized edits to employeeId, schoolId, userId, and role.
 */
async function updateTeacher(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      cleanupTeacherUploads(req.files);
      return res.status(400).json({ success: false, message: 'Invalid teacher ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, { includeArchived: true });
    if (error) {
      cleanupTeacherUploads(req.files);
      return res.status(scopeStatus || 403).json({ success: false, message: error });
    }

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const teacher = await Teacher.findOne(filter).select('+salary');
    if (!teacher) {
      cleanupTeacherUploads(req.files);
      return res.status(404).json({ success: false, message: 'Staff member not found or access denied.' });
    }

    // Explicitly ignore employeeId / schoolId / userId changes
    const updates = pickTeacherFields(req.body, false);
    Object.assign(teacher, updates);

    if (canViewSalary(req.user)) {
      const salary = parseSalaryInput(req.body);
      if (salary !== undefined) {
        teacher.salary = salary;
      }
    }

    const { profilePhoto, documents } = buildUploadedMetadata(req.files);
    const oldPhoto = profilePhoto && teacher.profilePhoto ? teacher.profilePhoto.storedName : null;
    if (profilePhoto) teacher.profilePhoto = profilePhoto;
    if (documents.length > 0) teacher.documents.push(...documents);

    teacher.updatedBy = req.user._id;
    await teacher.save();

    if (oldPhoto) safeDeleteTeacherFile(oldPhoto);

    // Keep linked User active state consistent if status changed
    if (teacher.userId && updates.status) {
      const shouldBeActive = teacher.status === 'Active' || teacher.status === 'On Leave';
      await User.findByIdAndUpdate(teacher.userId, { isActive: shouldBeActive });
    }

    return res.status(200).json({
      success: true,
      message: 'Staff record updated successfully.',
      teacher: teacher.toSafeObject({ includeSalary: canViewSalary(req.user) }),
    });
  } catch (err) {
    cleanupTeacherUploads(req.files);
    const formatted = formatError(err);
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
 * PATCH /api/teachers/:id/status
 */
async function updateTeacherStatus(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid teacher ID format.' });
    }

    const status = req.body && req.body.status ? String(req.body.status).trim() : '';
    if (!Teacher.CONSTANTS.TEACHER_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be one of: ' + Teacher.CONSTANTS.TEACHER_STATUSES.join(', '),
      });
    }

    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, { includeArchived: true });
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const teacher = await Teacher.findOne(filter).select('+salary');
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Staff member not found or access denied.' });
    }

    teacher.status = status;
    teacher.isArchived = status === 'Archived';
    teacher.archivedAt = status === 'Archived' ? new Date() : null;
    teacher.archivedBy = status === 'Archived' ? req.user._id : null;
    teacher.updatedBy = req.user._id;
    await teacher.save();

    if (teacher.userId) {
      const shouldBeActive = status === 'Active' || status === 'On Leave';
      await User.findByIdAndUpdate(teacher.userId, { isActive: shouldBeActive });
    }

    return res.status(200).json({
      success: true,
      message: `Staff status updated to ${status}.`,
      teacher: teacher.toSafeObject({ includeSalary: canViewSalary(req.user) }),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/teachers/:id/assignments
 * Updates assigned classes/sections/subjects and syncs assignedClasses to User account.
 */
async function updateTeacherAssignments(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid teacher ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, { includeArchived: false });
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const teacher = await Teacher.findOne(filter).select('+salary');
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Staff member not found or access denied.' });
    }

    const rawClasses = Array.isArray(req.body.assignedClasses) ? req.body.assignedClasses : [];
    const rawSubjects = Array.isArray(req.body.assignedSubjects) ? req.body.assignedSubjects : [];

    // Normalize & deduplicate class assignments
    const classKeys = new Set();
    const cleanedClasses = [];
    for (const item of rawClasses) {
      const classId = item && item.classId ? String(item.classId).trim() : '';
      const sectionId = item && item.sectionId ? String(item.sectionId).trim().toUpperCase() : '';
      if (!classId || !sectionId) {
        return res.status(400).json({
          success: false,
          message: 'Every class assignment must include both classId and sectionId.',
        });
      }
      const key = `${classId}__${sectionId}`;
      if (classKeys.has(key)) continue;
      classKeys.add(key);

      cleanedClasses.push({
        classId,
        sectionId,
        isClassTeacher: Boolean(item.isClassTeacher),
        academicSession: item.academicSession ? String(item.academicSession).trim() : '2026-2027',
      });
    }

    // Normalize & deduplicate subject assignments
    const subjectKeys = new Set();
    const cleanedSubjects = [];
    for (const item of rawSubjects) {
      const subjectName = item && item.subjectName ? String(item.subjectName).trim() : '';
      const classId = item && item.classId ? String(item.classId).trim() : '';
      const sectionId = item && item.sectionId ? String(item.sectionId).trim().toUpperCase() : '';
      if (!subjectName || !classId) {
        return res.status(400).json({
          success: false,
          message: 'Every subject assignment must include subjectName and classId.',
        });
      }
      const key = `${subjectName.toLowerCase()}__${classId}__${sectionId}`;
      if (subjectKeys.has(key)) continue;
      subjectKeys.add(key);

      cleanedSubjects.push({ subjectName, classId, sectionId });
    }

    teacher.assignedClasses = cleanedClasses;
    teacher.assignedSubjects = cleanedSubjects;
    teacher.updatedBy = req.user._id;
    await teacher.save();

    // Sync assignedClasses onto linked User account so Part 4 student scoping stays accurate
    if (teacher.userId) {
      await User.findByIdAndUpdate(teacher.userId, {
        assignedClasses: cleanedClasses.map((c) => ({
          classId: c.classId,
          sectionId: c.sectionId,
          isClassTeacher: c.isClassTeacher,
        })),
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Teacher assignments updated successfully.',
      teacher: teacher.toSafeObject({ includeSalary: canViewSalary(req.user) }),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/teachers/:id/account
 * Allows an authorized admin to initiate a TEACHER login account for an existing staff member.
 */
async function createTeacherAccount(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid teacher ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, { includeArchived: false });
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const teacher = await Teacher.findOne(filter).select('+salary');
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Staff member not found or access denied.' });
    }

    if (teacher.userId) {
      return res.status(409).json({
        success: false,
        message: 'This staff member is already linked to a user account.',
      });
    }

    const accountSetup = await provisionTeacherAccount(teacher);
    if (!accountSetup.created) {
      return res.status(409).json({
        success: false,
        message: accountSetup.message,
      });
    }

    teacher.updatedBy = req.user._id;
    await teacher.save();

    return res.status(201).json({
      success: true,
      message: accountSetup.message,
      accountSetup,
      teacher: teacher.toSafeObject({ includeSalary: canViewSalary(req.user) }),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/teachers/:id
 * Archives the teacher/staff record safely and deactivates any linked login account.
 */
async function archiveTeacher(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid teacher ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, { includeArchived: false });
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const teacher = await Teacher.findOne(filter);
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Staff member not found or access denied.' });
    }

    teacher.isArchived = true;
    teacher.status = 'Archived';
    teacher.archivedAt = new Date();
    teacher.archivedBy = req.user._id;
    teacher.updatedBy = req.user._id;
    await teacher.save();

    if (teacher.userId) {
      await User.findByIdAndUpdate(teacher.userId, { isActive: false });
    }

    return res.status(200).json({
      success: true,
      message: 'Staff record archived safely.',
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/teachers/:id/files/:storedName
 */
async function downloadTeacherFile(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid teacher ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, { includeArchived: true });
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const teacher = await Teacher.findOne(filter);
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Staff member not found or access denied.' });
    }

    const storedName = req.params.storedName;
    const isPhoto = teacher.profilePhoto && teacher.profilePhoto.storedName === storedName;
    const matchedDoc = Array.isArray(teacher.documents)
      ? teacher.documents.find((d) => d.storedName === storedName)
      : null;

    if (!isPhoto && !matchedDoc) {
      return res.status(404).json({ success: false, message: 'File not found.' });
    }

    const filePath = resolveSafeTeacherFilePath(storedName);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Stored file is unavailable.' });
    }

    const meta = isPhoto ? teacher.profilePhoto : matchedDoc;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${isPhoto ? 'inline' : 'attachment'}; filename="${sanitizeOriginalName(meta.originalName)}"`
    );

    return fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/teachers/:id/documents/:docId
 */
async function deleteTeacherDocument(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id) || !isValidObjectId(req.params.docId)) {
      return res.status(400).json({ success: false, message: 'Invalid ID format.' });
    }

    const { filter, error, status: scopeStatus } = buildTeacherAccessFilter(req.user, { includeArchived: true });
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    filter._id = new mongoose.Types.ObjectId(req.params.id);
    const teacher = await Teacher.findOne(filter).select('+salary');
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Staff member not found or access denied.' });
    }

    const doc = teacher.documents.id(req.params.docId);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }

    const storedName = doc.storedName;
    doc.deleteOne();
    teacher.updatedBy = req.user._id;
    await teacher.save();

    safeDeleteTeacherFile(storedName);

    return res.status(200).json({
      success: true,
      message: 'Document removed successfully.',
      teacher: teacher.toSafeObject({ includeSalary: canViewSalary(req.user) }),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createTeacher,
  getTeacherStats,
  getTeachers,
  getTeacherById,
  updateTeacher,
  updateTeacherStatus,
  updateTeacherAssignments,
  createTeacherAccount,
  archiveTeacher,
  downloadTeacherFile,
  deleteTeacherDocument,
  buildTeacherAccessFilter,
  canViewSalary,
};
