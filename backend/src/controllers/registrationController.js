const RegistrationCode = require('../models/RegistrationCode');
const RegistrationRequest = require('../models/RegistrationRequest');
const User = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const ParentStudent = require('../models/ParentStudent');
const { ROLES } = require('../constants/roles');
const { isValidEmail, validatePasswordStrength } = require('../utils/validators');
const { handleMongooseError } = require('../utils/schoolScope');

const PHONE_REGEX = /^[+\d\s\-()]{7,20}$/;

function validateCommonRegistrationInput(body) {
  const fullName = body && typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const email = body && typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const mobileNumber = body && typeof body.mobileNumber === 'string' ? body.mobileNumber.trim() : '';
  const registrationCode = body && typeof body.registrationCode === 'string' ? body.registrationCode.trim() : '';
  const password = body && typeof body.password === 'string' ? body.password : '';
  const confirmPassword = body && typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
  const termsAccepted = Boolean(body && body.termsAccepted);

  if (!fullName || fullName.length < 2 || fullName.length > 100) {
    return { error: 'Full name must be between 2 and 100 characters.' };
  }
  if (!isValidEmail(email)) {
    return { error: 'Please provide a valid email address.' };
  }
  if (!mobileNumber || !PHONE_REGEX.test(mobileNumber)) {
    return { error: 'Please provide a valid mobile number.' };
  }
  if (!registrationCode || registrationCode.length < 6) {
    return { error: 'A valid school-issued registration code is required.' };
  }
  const pwdError = validatePasswordStrength(password);
  if (pwdError) return { error: pwdError };
  if (password !== confirmPassword) {
    return { error: 'Password and confirm password do not match.' };
  }
  if (!termsAccepted) {
    return { error: 'You must accept the Terms and Conditions to register.' };
  }

  return { fullName, email, mobileNumber, registrationCode, password };
}

/**
 * Atomically consumes a registration code matching hash, type, active flag, expiry, and usage cap.
 * Prevents race conditions and brute-force abuse.
 */
async function consumeRegistrationCode(rawCode, expectedType) {
  const codeHash = RegistrationCode.hashCode(rawCode);
  const now = new Date();
  const codeDoc = await RegistrationCode.findOneAndUpdate(
    {
      codeHash,
      registrationType: expectedType,
      isActive: true,
      expiresAt: { $gt: now },
      $expr: { $lt: ['$usedCount', '$maxUses'] },
    },
    { $inc: { usedCount: 1 } },
    { new: true }
  );
  return codeDoc;
}

async function releaseRegistrationCode(codeId) {
  if (!codeId) return;
  await RegistrationCode.updateOne(
    { _id: codeId, usedCount: { $gt: 0 } },
    { $inc: { usedCount: -1 } }
  ).catch(() => {});
}

/**
 * POST /api/auth/register/student
 * Public registration for STUDENT only. Ignores any client-supplied role or schoolId.
 */
async function registerStudent(req, res) {
  let consumedCode = null;
  let createdUser = null;
  try {
    const common = validateCommonRegistrationInput(req.body || {});
    if (common.error) return res.status(400).json({ success: false, message: common.error });

    const admissionNumber = String((req.body && req.body.admissionNumber) || '').trim().toUpperCase();
    if (!admissionNumber) {
      return res.status(400).json({ success: false, message: 'Admission number is required.' });
    }

    const existingEmail = await User.findOne({ email: common.email }).select('_id');
    if (existingEmail) {
      return res.status(409).json({ success: false, message: 'An account with this email address already exists.' });
    }

    consumedCode = await consumeRegistrationCode(common.registrationCode, 'STUDENT');
    if (!consumedCode) {
      return res.status(400).json({
        success: false,
        message: 'Invalid, expired, or fully used student registration code.',
      });
    }

    // Verify existing student inside the REGISTRATION CODE's schoolId (never client schoolId!)
    const student = await Student.findOne({
      schoolId: consumedCode.schoolId,
      admissionNumber,
      isDeleted: false,
    });
    if (!student) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(404).json({
        success: false,
        message: 'No matching student record found for this admission number at the issued school.',
      });
    }
    if (student.userId) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(409).json({
        success: false,
        message: 'This student admission number is already linked to an existing account.',
      });
    }

    const existingReq = await RegistrationRequest.findOne({
      schoolId: consumedCode.schoolId,
      linkedRecordModel: 'Student',
      linkedRecordId: student._id,
      status: 'PENDING',
    });
    if (existingReq) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(409).json({
        success: false,
        message: 'A pending registration request already exists for this admission number.',
      });
    }

    const now = new Date();
    createdUser = await User.create({
      fullName: common.fullName,
      email: common.email,
      mobileNumber: common.mobileNumber,
      password: common.password,
      role: ROLES.STUDENT,
      schoolId: consumedCode.schoolId,
      isActive: false,
      accountStatus: 'PENDING',
      termsAcceptedAt: now,
    });

    await RegistrationRequest.create({
      userId: createdUser._id,
      registrationType: 'STUDENT',
      schoolId: consumedCode.schoolId,
      linkedRecordId: student._id,
      linkedRecordModel: 'Student',
      registrationCodeId: consumedCode._id,
      metadata: {
        mobileNumber: common.mobileNumber,
        admissionNumber,
        termsAcceptedAt: now,
      },
      status: 'PENDING',
      history: [{ status: 'PENDING', reason: 'Submitted via Student Sign Up.', actorId: createdUser._id, at: now }],
    });

    await RegistrationCode.updateOne(
      { _id: consumedCode._id },
      { $push: { usageHistory: { userId: createdUser._id, usedAt: now } } }
    );

    return res.status(201).json({
      success: true,
      code: 'REGISTRATION_PENDING',
      message: 'Student registration submitted successfully. Your account is pending school administrator approval.',
      data: {
        email: createdUser.email,
        registrationType: 'STUDENT',
        status: 'PENDING',
      },
    });
  } catch (err) {
    if (createdUser) await User.deleteOne({ _id: createdUser._id }).catch(() => {});
    if (consumedCode) await releaseRegistrationCode(consumedCode._id);
    const handled = handleMongooseError(res, err, 'An account with this email already exists.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to submit student registration.' });
  }
}

/**
 * POST /api/auth/register/parent
 * Public registration for PARENT only. Never auto-links a child solely by admission number or name!
 */
async function registerParent(req, res) {
  let consumedCode = null;
  let createdUser = null;
  try {
    const common = validateCommonRegistrationInput(req.body || {});
    if (common.error) return res.status(400).json({ success: false, message: common.error });

    const admissionNumber = String((req.body && req.body.admissionNumber) || '').trim().toUpperCase();
    const relationship = ParentStudent.RELATIONSHIPS.includes(req.body && req.body.relationship)
      ? req.body.relationship
      : 'Guardian';

    if (!admissionNumber) {
      return res.status(400).json({ success: false, message: "Child's admission number is required." });
    }

    const existingEmail = await User.findOne({ email: common.email }).select('_id');
    if (existingEmail) {
      return res.status(409).json({ success: false, message: 'An account with this email address already exists.' });
    }

    consumedCode = await consumeRegistrationCode(common.registrationCode, 'PARENT');
    if (!consumedCode) {
      return res.status(400).json({
        success: false,
        message: 'Invalid, expired, or fully used parent registration code.',
      });
    }

    const student = await Student.findOne({
      schoolId: consumedCode.schoolId,
      admissionNumber,
      isDeleted: false,
    });
    if (!student) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(404).json({
        success: false,
        message: 'No matching child record found for this admission number at the issued school.',
      });
    }

    // If the code is an admin-issued child-specific invite, enforce exact student match
    let childInviteVerified = false;
    if (consumedCode.allowedStudentId) {
      if (String(consumedCode.allowedStudentId) !== String(student._id)) {
        await releaseRegistrationCode(consumedCode._id);
        consumedCode = null;
        return res.status(403).json({
          success: false,
          message: 'This registration code is not authorized for the specified student.',
        });
      }
      childInviteVerified = true;
    }

    const now = new Date();
    createdUser = await User.create({
      fullName: common.fullName,
      email: common.email,
      mobileNumber: common.mobileNumber,
      password: common.password,
      role: ROLES.PARENT,
      schoolId: consumedCode.schoolId,
      isActive: false,
      accountStatus: 'PENDING',
      termsAcceptedAt: now,
    });

    await RegistrationRequest.create({
      userId: createdUser._id,
      registrationType: 'PARENT',
      schoolId: consumedCode.schoolId,
      linkedRecordId: student._id,
      linkedRecordModel: 'Student',
      registrationCodeId: consumedCode._id,
      metadata: {
        mobileNumber: common.mobileNumber,
        admissionNumber,
        relationship,
        childInviteVerified,
        termsAcceptedAt: now,
      },
      status: 'PENDING',
      history: [{
        status: 'PENDING',
        reason: childInviteVerified
          ? 'Submitted with administrator-issued child-link invitation.'
          : 'Submitted via Parent Sign Up (requires administrator verification of child link).',
        actorId: createdUser._id,
        at: now,
      }],
    });

    await RegistrationCode.updateOne(
      { _id: consumedCode._id },
      { $push: { usageHistory: { userId: createdUser._id, usedAt: now } } }
    );

    return res.status(201).json({
      success: true,
      code: 'REGISTRATION_PENDING',
      message: 'Parent registration submitted successfully. Your account and child link require school administrator approval.',
      data: {
        email: createdUser.email,
        registrationType: 'PARENT',
        status: 'PENDING',
        childInviteVerified,
      },
    });
  } catch (err) {
    if (createdUser) await User.deleteOne({ _id: createdUser._id }).catch(() => {});
    if (consumedCode) await releaseRegistrationCode(consumedCode._id);
    const handled = handleMongooseError(res, err, 'An account with this email already exists.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to submit parent registration.' });
  }
}

/**
 * POST /api/auth/register/teacher
 * Public registration for TEACHER only. Ignores any client-supplied role or schoolId.
 */
async function registerTeacher(req, res) {
  let consumedCode = null;
  let createdUser = null;
  try {
    const common = validateCommonRegistrationInput(req.body || {});
    if (common.error) return res.status(400).json({ success: false, message: common.error });

    const employeeId = String((req.body && req.body.employeeId) || '').trim().toUpperCase();
    const qualification = String((req.body && req.body.qualification) || '').trim().slice(0, 120);
    const department = String((req.body && req.body.department) || '').trim().slice(0, 120);

    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'Employee ID is required.' });
    }

    const existingEmail = await User.findOne({ email: common.email }).select('_id');
    if (existingEmail) {
      return res.status(409).json({ success: false, message: 'An account with this email address already exists.' });
    }

    consumedCode = await consumeRegistrationCode(common.registrationCode, 'TEACHER');
    if (!consumedCode) {
      return res.status(400).json({
        success: false,
        message: 'Invalid, expired, or fully used teacher registration code.',
      });
    }

    const teacher = await Teacher.findOne({
      schoolId: consumedCode.schoolId,
      employeeId,
      status: { $ne: 'Archived' },
    });
    if (!teacher) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(404).json({
        success: false,
        message: 'No matching active teacher record found for this employee ID at the issued school.',
      });
    }
    if (teacher.userId) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(409).json({
        success: false,
        message: 'This employee ID is already linked to an existing user account.',
      });
    }

    const existingReq = await RegistrationRequest.findOne({
      schoolId: consumedCode.schoolId,
      linkedRecordModel: 'Teacher',
      linkedRecordId: teacher._id,
      status: 'PENDING',
    });
    if (existingReq) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(409).json({
        success: false,
        message: 'A pending registration request already exists for this employee ID.',
      });
    }

    const now = new Date();
    createdUser = await User.create({
      fullName: common.fullName,
      email: common.email,
      mobileNumber: common.mobileNumber,
      password: common.password,
      role: ROLES.TEACHER,
      schoolId: consumedCode.schoolId,
      isActive: false,
      accountStatus: 'PENDING',
      termsAcceptedAt: now,
    });

    await RegistrationRequest.create({
      userId: createdUser._id,
      registrationType: 'TEACHER',
      schoolId: consumedCode.schoolId,
      linkedRecordId: teacher._id,
      linkedRecordModel: 'Teacher',
      registrationCodeId: consumedCode._id,
      metadata: {
        mobileNumber: common.mobileNumber,
        employeeId,
        qualification,
        department,
        termsAcceptedAt: now,
      },
      status: 'PENDING',
      history: [{ status: 'PENDING', reason: 'Submitted via Teacher Sign Up.', actorId: createdUser._id, at: now }],
    });

    await RegistrationCode.updateOne(
      { _id: consumedCode._id },
      { $push: { usageHistory: { userId: createdUser._id, usedAt: now } } }
    );

    return res.status(201).json({
      success: true,
      code: 'REGISTRATION_PENDING',
      message: 'Teacher registration submitted successfully. Your account is pending school administrator approval.',
      data: {
        email: createdUser.email,
        registrationType: 'TEACHER',
        status: 'PENDING',
      },
    });
  } catch (err) {
    if (createdUser) await User.deleteOne({ _id: createdUser._id }).catch(() => {});
    if (consumedCode) await releaseRegistrationCode(consumedCode._id);
    const handled = handleMongooseError(res, err, 'An account with this email already exists.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to submit teacher registration.' });
  }
}

/**
 * GET /api/auth/registration-status?email=...
 * Returns safe registration status without exposing passwords, codes, or internal IDs.
 */
async function getRegistrationStatus(req, res) {
  try {
    const email = req.query && typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const user = await User.findOne({ email }).select('accountStatus role createdAt');
    if (!user) {
      return res.status(200).json({
        success: true,
        data: { status: 'NOT_FOUND', message: 'No registration found for this email address.' },
      });
    }

    const reqDoc = await RegistrationRequest.findOne({ userId: user._id }).select('status rejectionReason reviewedAt createdAt registrationType');
    const status = reqDoc ? reqDoc.status : user.accountStatus;

    const messages = {
      PENDING: 'Your registration is currently awaiting school administrator approval.',
      APPROVED: 'Your registration has been approved! You can sign in now.',
      ACTIVE: 'Your account is active. You can sign in now.',
      REJECTED: 'Your registration request was rejected. Please contact your school administrator.',
      SUSPENDED: 'Your account is currently suspended. Please contact your school administrator.',
    };

    return res.status(200).json({
      success: true,
      data: {
        status,
        registrationType: reqDoc ? reqDoc.registrationType : user.role,
        message: messages[status] || 'Contact your school administrator for details.',
        submittedAt: reqDoc ? reqDoc.createdAt : user.createdAt,
        reviewedAt: reqDoc ? reqDoc.reviewedAt : null,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to check registration status.' });
  }
}

/**
 * POST /api/parent-portal/children/link
 * Allows an APPROVED parent to link an additional child using an admin-issued single-use
 * PARENT code explicitly bound to that child (allowedStudentId) — NEVER admission number alone!
 */
async function linkAdditionalChild(req, res) {
  let consumedCode = null;
  try {
    const admissionNumber = String((req.body && req.body.admissionNumber) || '').trim().toUpperCase();
    const registrationCode = String((req.body && req.body.registrationCode) || '').trim();
    const relationship = ParentStudent.RELATIONSHIPS.includes(req.body && req.body.relationship)
      ? req.body.relationship
      : 'Guardian';

    if (!admissionNumber || !registrationCode) {
      return res.status(400).json({
        success: false,
        message: 'Both admissionNumber and an administrator-issued child-link code are required.',
      });
    }

    consumedCode = await consumeRegistrationCode(registrationCode, 'PARENT');
    if (!consumedCode) {
      return res.status(400).json({
        success: false,
        message: 'Invalid, expired, or already used child-link invitation code.',
      });
    }

    if (String(consumedCode.schoolId) !== String(req.user.schoolId)) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(403).json({
        success: false,
        message: 'Cross-school child linking is not permitted.',
      });
    }

    if (!consumedCode.allowedStudentId) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(400).json({
        success: false,
        message: 'This code is not bound to a specific child invitation. Ask your school admin for a child-specific invite code.',
      });
    }

    const student = await Student.findOne({
      _id: consumedCode.allowedStudentId,
      schoolId: req.user.schoolId,
      admissionNumber,
      isDeleted: false,
    });
    if (!student) {
      await releaseRegistrationCode(consumedCode._id);
      consumedCode = null;
      return res.status(403).json({
        success: false,
        message: 'Invitation code does not match the provided admission number.',
      });
    }

    const link = await ParentStudent.findOneAndUpdate(
      { schoolId: req.user.schoolId, parentUserId: req.user._id, studentId: student._id },
      {
        $set: { status: 'active', relationship, updatedBy: req.user._id },
        $setOnInsert: { createdBy: req.user._id, isPrimaryGuardian: false },
      },
      { upsert: true, new: true }
    );

    const activeParentIds = await ParentStudent.find({
      schoolId: req.user.schoolId,
      studentId: student._id,
      status: 'active',
    }).distinct('parentUserId');
    await Student.updateOne({ _id: student._id }, { $set: { linkedParentIds: activeParentIds } });

    await RegistrationCode.updateOne(
      { _id: consumedCode._id },
      { $push: { usageHistory: { userId: req.user._id, usedAt: new Date() } } }
    );

    return res.status(201).json({
      success: true,
      message: `${student.firstName} ${student.lastName} has been linked to your parent account.`,
      data: link,
    });
  } catch (err) {
    if (consumedCode) await releaseRegistrationCode(consumedCode._id);
    return res.status(500).json({ success: false, message: 'Failed to link additional child.' });
  }
}

module.exports = {
  validateCommonRegistrationInput,
  consumeRegistrationCode,
  registerStudent,
  registerParent,
  registerTeacher,
  getRegistrationStatus,
  linkAdditionalChild,
};
