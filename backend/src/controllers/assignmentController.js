const fs = require('fs');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const AcademicSession = require('../models/AcademicSession');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const { ROLES } = require('../constants/roles');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
  handleMongooseError,
} = require('../utils/schoolScope');
const {
  resolvePart10SchoolId,
  getTeacherForUser,
  getAuthorizedStudentsForUser,
  getActiveTeacherAssignments,
  matchesTeacherAssignment,
} = require('../utils/part10Scope');
const {
  buildAttachmentMeta,
  cleanupUploadedFiles,
  resolveSafeUploadPath,
  safeDeleteUploadFile,
} = require('../middleware/assignmentUploadMiddleware');

const ASSIGNMENT_POPULATE = [
  { path: 'academicSessionId', select: 'name isCurrent' },
  { path: 'classId', select: 'name numericLevel' },
  { path: 'sectionId', select: 'name' },
  { path: 'subjectId', select: 'name code' },
  { path: 'teacherId', select: 'firstName lastName employeeId' },
];

async function createAssignment(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER],
    });
    if (scope.error) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(scope.status).json({ success: false, message: scope.error });
    }

    const {
      title,
      description,
      academicSessionId,
      classId,
      sectionId,
      subjectId,
      teacherId: requestedTeacherId,
      assignedDate,
      dueDate,
      maximumMarks,
      status,
    } = req.body || {};

    if (!title || !description || !dueDate) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(400).json({ success: false, message: 'title, description, and dueDate are required.' });
    }

    for (const [k, v] of Object.entries({ academicSessionId, classId, subjectId })) {
      if (!isValidObjectId(String(v || ''))) {
        cleanupUploadedFiles('assignments', req.files);
        return res.status(400).json({ success: false, message: `Valid ${k} is required.` });
      }
    }

    let teacherDoc = null;
    if (req.user.role === ROLES.TEACHER) {
      teacherDoc = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacherDoc) {
        cleanupUploadedFiles('assignments', req.files);
        return res.status(403).json({ success: false, message: 'No active teacher profile is linked to your account.' });
      }
    } else if (isValidObjectId(String(requestedTeacherId || ''))) {
      teacherDoc = await Teacher.findOne({ _id: requestedTeacherId, schoolId: scope.schoolId, status: { $ne: 'Archived' } });
    } else {
      teacherDoc = await Teacher.findOne({ schoolId: scope.schoolId, status: { $ne: 'Archived' } });
    }

    if (!teacherDoc) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(404).json({ success: false, message: 'Teacher not found in this school.' });
    }

    const [session, cls, subject, section] = await Promise.all([
      AcademicSession.findOne({ _id: academicSessionId, schoolId: scope.schoolId }),
      ClassModel.findOne({ _id: classId, schoolId: scope.schoolId }),
      Subject.findOne({ _id: subjectId, schoolId: scope.schoolId }),
      sectionId && isValidObjectId(String(sectionId))
        ? Section.findOne({ _id: sectionId, schoolId: scope.schoolId })
        : null,
    ]);

    if (!session || !cls || !subject) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(404).json({ success: false, message: 'Session, class, or subject not found in this school.' });
    }
    if (sectionId && (!section || String(section.classId) !== String(cls._id))) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(400).json({ success: false, message: 'Invalid section for the selected class.' });
    }

    // Teachers may only create assignments for classes/subjects assigned to them
    if (req.user.role === ROLES.TEACHER) {
      const assignments = await getActiveTeacherAssignments(teacherDoc._id, scope.schoolId, session._id);
      if (!matchesTeacherAssignment(assignments, { classId: cls._id, sectionId: section ? section._id : null, subjectId: subject._id })) {
        cleanupUploadedFiles('assignments', req.files);
        return res.status(403).json({
          success: false,
          message: 'You can create assignments only for your assigned classes and subjects.',
        });
      }
    }

    const aDate = assignedDate ? new Date(assignedDate) : new Date();
    const dDate = new Date(dueDate);
    if (Number.isNaN(dDate.getTime()) || Number.isNaN(aDate.getTime())) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(400).json({ success: false, message: 'Valid assignedDate and dueDate are required.' });
    }

    const assignment = await Assignment.create({
      title: String(title).trim(),
      description: String(description).trim(),
      academicSessionId: session._id,
      classId: cls._id,
      sectionId: section ? section._id : null,
      subjectId: subject._id,
      teacherId: teacherDoc._id,
      attachments: buildAttachmentMeta(req.files || []),
      assignedDate: aDate,
      dueDate: dDate,
      maximumMarks: Math.max(1, Number(maximumMarks) || 100),
      status: ['draft', 'published', 'closed'].includes(status) ? status : 'published',
      schoolId: scope.schoolId,
      createdBy: req.user._id,
    });

    const populated = await Assignment.findById(assignment._id).populate(ASSIGNMENT_POPULATE);
    return res.status(201).json({
      success: true,
      message: 'Assignment created successfully.',
      data: populated,
    });
  } catch (err) {
    cleanupUploadedFiles('assignments', req.files);
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to create assignment.' });
  }
}

async function listAssignments(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = { schoolId: scope.schoolId };
    if (req.query.classId && isValidObjectId(req.query.classId)) filter.classId = req.query.classId;
    if (req.query.sectionId && isValidObjectId(req.query.sectionId)) filter.sectionId = req.query.sectionId;
    if (req.query.subjectId && isValidObjectId(req.query.subjectId)) filter.subjectId = req.query.subjectId;
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) filter.academicSessionId = req.query.academicSessionId;
    if (req.query.status && Assignment.STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (req.query.search) {
      const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
      filter.$or = [{ title: rx }, { description: rx }];
    }

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher) return res.status(200).json({ success: true, data: [], pagination: paginationMeta(0, 1, 20, 0) });
      filter.teacherId = teacher._id;
    } else if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      const classIds = students.map((s) => s.classRef).filter(Boolean);
      if (!classIds.length) {
        return res.status(200).json({ success: true, data: [], pagination: paginationMeta(0, 1, 20, 0) });
      }
      filter.classId = { $in: classIds };
      filter.status = { $in: ['published', 'closed'] };
    }

    const { page, limit, skip } = getPagination(req.query);
    const sortDir = req.query.sort === 'oldest' ? 1 : -1;
    const [items, total] = await Promise.all([
      Assignment.find(filter)
        .populate(ASSIGNMENT_POPULATE)
        .sort({ dueDate: sortDir, createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Assignment.countDocuments(filter),
    ]);

    // Enrich counts / own submission status
    const ids = items.map((i) => i._id);
    let data = items.map((i) => i.toJSON());

    if (ids.length > 0 && [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER].includes(req.user.role)) {
      const counts = await AssignmentSubmission.aggregate([
        { $match: { schoolId: scope.schoolId, assignmentId: { $in: ids } } },
        { $group: { _id: '$assignmentId', count: { $sum: 1 } } },
      ]);
      const map = new Map(counts.map((c) => [String(c._id), c.count]));
      data = data.map((d) => ({ ...d, submissionCount: map.get(String(d._id)) || 0 }));
    } else if (ids.length > 0 && req.user.role === ROLES.STUDENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      if (students.length) {
        const subs = await AssignmentSubmission.find({
          schoolId: scope.schoolId,
          studentId: students[0]._id,
          assignmentId: { $in: ids },
        }).select('assignmentId status marks feedback submittedAt');
        const map = new Map(subs.map((s) => [String(s.assignmentId), s.toJSON()]));
        data = data.map((d) => ({ ...d, mySubmission: map.get(String(d._id)) || null }));
      }
    }

    return res.status(200).json({
      success: true,
      data,
      pagination: paginationMeta(total, page, limit, data.length),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load assignments.' });
  }
}

async function getStudentAssignments(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    let { studentId } = req.params;
    if (studentId === 'me' && req.user.role === ROLES.STUDENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      if (!students.length) return res.status(404).json({ success: false, message: 'Student profile not found.' });
      studentId = String(students[0]._id);
    }

    if (!isValidObjectId(studentId)) {
      return res.status(400).json({ success: false, message: 'Invalid studentId.' });
    }

    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const authorized = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      if (!authorized.some((s) => String(s._id) === String(studentId))) {
        return res.status(403).json({ success: false, message: 'Access denied to this student assignments.' });
      }
    }

    const student = await Student.findOne({ _id: studentId, schoolId: scope.schoolId, isDeleted: false });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found.' });
    if (!student.classRef) return res.status(200).json({ success: true, student, data: [] });

    const sectionCond = student.sectionRef
      ? { $or: [{ sectionId: null }, { sectionId: student.sectionRef }] }
      : {};

    const assignments = await Assignment.find({
      schoolId: scope.schoolId,
      classId: student.classRef,
      status: { $in: ['published', 'closed'] },
      ...sectionCond,
    })
      .populate(ASSIGNMENT_POPULATE)
      .sort({ dueDate: -1 });

    const subs = await AssignmentSubmission.find({
      schoolId: scope.schoolId,
      studentId: student._id,
      assignmentId: { $in: assignments.map((a) => a._id) },
    });
    const subMap = new Map(subs.map((s) => [String(s.assignmentId), s.toJSON()]));

    const data = assignments.map((a) => ({
      ...a.toJSON(),
      submission: subMap.get(String(a._id)) || { status: 'Pending' },
    }));

    return res.status(200).json({
      success: true,
      student: {
        id: student._id,
        fullName: `${student.firstName} ${student.lastName}`.trim(),
        admissionNumber: student.admissionNumber,
      },
      data,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load student assignments.' });
  }
}

async function getAssignmentById(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }

    const assignment = await Assignment.findOne({ _id: req.params.id, schoolId: scope.schoolId }).populate(ASSIGNMENT_POPULATE);
    if (!assignment) return res.status(404).json({ success: false, message: 'Assignment not found.' });

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(assignment.teacherId._id) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to this assignment.' });
      }
    } else if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      const allowed = students.some(
        (s) =>
          String(s.classRef) === String(assignment.classId._id) &&
          (!assignment.sectionId || String(s.sectionRef) === String(assignment.sectionId._id))
      );
      if (!allowed || assignment.status === 'draft') {
        return res.status(403).json({ success: false, message: 'Access denied to this assignment.' });
      }
    }

    const result = assignment.toJSON();
    if (req.user.role === ROLES.STUDENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      if (students.length) {
        const sub = await AssignmentSubmission.findOne({
          schoolId: scope.schoolId,
          assignmentId: assignment._id,
          studentId: students[0]._id,
        });
        result.mySubmission = sub ? sub.toJSON() : null;
      }
    } else if (req.user.role === ROLES.PARENT) {
      const kids = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      const kidIds = kids.map((k) => k._id);
      const subs = await AssignmentSubmission.find({
        schoolId: scope.schoolId,
        assignmentId: assignment._id,
        studentId: { $in: kidIds },
      }).populate('studentId', 'firstName lastName admissionNumber');
      result.childrenSubmissions = subs.map((s) => s.toJSON());
    } else {
      result.submissionCount = await AssignmentSubmission.countDocuments({
        schoolId: scope.schoolId,
        assignmentId: assignment._id,
      });
    }

    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load assignment.' });
  }
}

async function updateAssignment(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER],
    });
    if (scope.error) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(scope.status).json({ success: false, message: scope.error });
    }

    if (!isValidObjectId(req.params.id)) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }

    const assignment = await Assignment.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!assignment) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(assignment.teacherId) !== String(teacher._id)) {
        cleanupUploadedFiles('assignments', req.files);
        return res.status(403).json({ success: false, message: 'You can only update your own assignments.' });
      }
    }

    const subCount = await AssignmentSubmission.countDocuments({
      schoolId: scope.schoolId,
      assignmentId: assignment._id,
    });
    if (subCount > 0 && req.user.role === ROLES.TEACHER) {
      cleanupUploadedFiles('assignments', req.files);
      return res.status(409).json({
        success: false,
        message: 'Cannot edit assignment after students have submitted work.',
      });
    }

    const { title, description, dueDate, maximumMarks, status } = req.body || {};
    if (title !== undefined) assignment.title = String(title).trim();
    if (description !== undefined) assignment.description = String(description).trim();
    if (dueDate !== undefined) assignment.dueDate = new Date(dueDate);
    if (maximumMarks !== undefined) assignment.maximumMarks = Math.max(1, Number(maximumMarks));
    if (status && Assignment.STATUSES.includes(status)) assignment.status = status;

    if (Array.isArray(req.files) && req.files.length > 0) {
      assignment.attachments.push(...buildAttachmentMeta(req.files));
    }

    await assignment.save();
    const populated = await Assignment.findById(assignment._id).populate(ASSIGNMENT_POPULATE);
    return res.status(200).json({
      success: true,
      message: 'Assignment updated successfully.',
      data: populated,
    });
  } catch (err) {
    cleanupUploadedFiles('assignments', req.files);
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to update assignment.' });
  }
}

async function deleteAssignment(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }

    const assignment = await Assignment.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!assignment) return res.status(404).json({ success: false, message: 'Assignment not found.' });

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(assignment.teacherId) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'You can only delete your own assignments.' });
      }
    }

    const subCount = await AssignmentSubmission.countDocuments({
      schoolId: scope.schoolId,
      assignmentId: assignment._id,
    });
    if (subCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete assignment because ${subCount} submission(s) already exist. Close it instead.`,
      });
    }

    (assignment.attachments || []).forEach((att) => safeDeleteUploadFile('assignments', att.storedName));
    await assignment.deleteOne();
    return res.status(200).json({ success: true, message: 'Assignment deleted successfully.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to delete assignment.' });
  }
}

async function submitAssignment(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.STUDENT] });
    if (scope.error) {
      cleanupUploadedFiles('submissions', req.files);
      return res.status(scope.status).json({ success: false, message: scope.error });
    }

    if (!isValidObjectId(req.params.id)) {
      cleanupUploadedFiles('submissions', req.files);
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }

    const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
    if (!students.length) {
      cleanupUploadedFiles('submissions', req.files);
      return res.status(403).json({ success: false, message: 'No student profile linked to your account.' });
    }
    const student = students[0];

    // Prevent submitting work for another student
    if (req.body && req.body.studentId && String(req.body.studentId) !== String(student._id)) {
      cleanupUploadedFiles('submissions', req.files);
      return res.status(403).json({ success: false, message: 'You cannot submit an assignment on behalf of another student.' });
    }

    const assignment = await Assignment.findOne({
      _id: req.params.id,
      schoolId: scope.schoolId,
      status: 'published',
    });
    if (!assignment) {
      cleanupUploadedFiles('submissions', req.files);
      return res.status(404).json({ success: false, message: 'Published assignment not found.' });
    }

    if (
      String(student.classRef) !== String(assignment.classId) ||
      (assignment.sectionId && String(student.sectionRef) !== String(assignment.sectionId))
    ) {
      cleanupUploadedFiles('submissions', req.files);
      return res.status(403).json({ success: false, message: 'This assignment is not assigned to your class/section.' });
    }

    const submissionText = String((req.body && req.body.submissionText) || '').trim();
    const newFiles = Array.isArray(req.files) ? req.files : [];
    if (!submissionText && newFiles.length === 0) {
      cleanupUploadedFiles('submissions', req.files);
      return res.status(400).json({ success: false, message: 'Provide submission comments or attach at least one file.' });
    }

    const now = new Date();
    const nextStatus = now > new Date(assignment.dueDate) ? 'Late' : 'Submitted';

    const existing = await AssignmentSubmission.findOne({
      schoolId: scope.schoolId,
      assignmentId: assignment._id,
      studentId: student._id,
    });

    if (existing) {
      if (existing.status !== 'Returned for Correction') {
        cleanupUploadedFiles('submissions', req.files);
        return res.status(409).json({
          success: false,
          message: `Assignment already submitted (status: ${existing.status}). You can resubmit only if returned for correction.`,
        });
      }
      existing.submissionText = submissionText || existing.submissionText;
      if (newFiles.length) existing.attachments.push(...buildAttachmentMeta(newFiles));
      existing.submittedAt = now;
      existing.status = nextStatus;
      await existing.save();

      return res.status(200).json({
        success: true,
        message: 'Assignment resubmitted successfully.',
        data: existing,
      });
    }

    const submission = await AssignmentSubmission.create({
      assignmentId: assignment._id,
      studentId: student._id,
      submissionText,
      attachments: buildAttachmentMeta(newFiles),
      submittedAt: now,
      status: nextStatus,
      schoolId: scope.schoolId,
    });

    return res.status(201).json({
      success: true,
      message: nextStatus === 'Late' ? 'Assignment submitted (marked Late).' : 'Assignment submitted successfully.',
      data: submission,
    });
  } catch (err) {
    cleanupUploadedFiles('submissions', req.files);
    const handled = handleMongooseError(res, err, 'You have already submitted this assignment.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to submit assignment.' });
  }
}

async function listAssignmentSubmissions(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }

    const assignment = await Assignment.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!assignment) return res.status(404).json({ success: false, message: 'Assignment not found.' });

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(assignment.teacherId) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to submissions for this assignment.' });
      }
    }

    const subs = await AssignmentSubmission.find({
      schoolId: scope.schoolId,
      assignmentId: assignment._id,
    })
      .populate('studentId', 'firstName lastName admissionNumber rollNumber classId sectionId')
      .populate('reviewedBy', 'fullName email')
      .sort({ submittedAt: -1 });

    return res.status(200).json({
      success: true,
      assignment: assignment.toJSON(),
      data: subs,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load submissions.' });
  }
}

async function downloadAssignmentFile(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }

    const assignment = await Assignment.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!assignment) return res.status(404).json({ success: false, message: 'Assignment not found.' });

    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      const allowed = students.some((s) => String(s.classRef) === String(assignment.classId));
      if (!allowed || assignment.status === 'draft') {
        return res.status(403).json({ success: false, message: 'Access denied to this attachment.' });
      }
    } else if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(assignment.teacherId) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to this attachment.' });
      }
    }

    const meta = (assignment.attachments || []).find((a) => a.storedName === req.params.storedName);
    if (!meta) return res.status(404).json({ success: false, message: 'Attachment not found.' });

    const safePath = resolveSafeUploadPath('assignments', meta.storedName);
    if (!safePath || !fs.existsSync(safePath)) {
      return res.status(404).json({ success: false, message: 'Attachment file is missing on server.' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(safePath, meta.originalName);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to download attachment.' });
  }
}

module.exports = {
  createAssignment,
  listAssignments,
  getStudentAssignments,
  getAssignmentById,
  updateAssignment,
  deleteAssignment,
  submitAssignment,
  listAssignmentSubmissions,
  downloadAssignmentFile,
};
