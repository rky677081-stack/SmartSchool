const Timetable = require('../models/Timetable');
const Period = require('../models/Period');
const AcademicSession = require('../models/AcademicSession');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const { ROLES } = require('../constants/roles');
const {
  isValidObjectId,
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
  normalizeDayOfWeek,
} = require('../utils/part10Scope');

const POPULATE_FIELDS = [
  { path: 'academicSessionId', select: 'name isCurrent status' },
  { path: 'classId', select: 'name numericLevel' },
  { path: 'sectionId', select: 'name' },
  { path: 'periodId', select: 'name periodNumber startTime endTime isBreak workingDays' },
  { path: 'subjectId', select: 'name code subjectType' },
  { path: 'teacherId', select: 'firstName lastName employeeId designation' },
];

async function validateTimetableReferences(schoolId, payload, excludeId = null) {
  const {
    academicSessionId,
    classId,
    sectionId,
    periodId,
    subjectId,
    teacherId,
    dayOfWeek,
    roomNumber,
  } = payload;

  const ids = { academicSessionId, classId, sectionId, periodId, subjectId, teacherId };
  for (const [key, val] of Object.entries(ids)) {
    if (!isValidObjectId(String(val || ''))) {
      return { error: `A valid ${key} is required.`, status: 400 };
    }
  }

  const normalizedDay = normalizeDayOfWeek(dayOfWeek);
  if (!normalizedDay) {
    return { error: 'Valid dayOfWeek (Monday through Sunday) is required.', status: 400 };
  }

  const [session, cls, section, period, subject, teacher] = await Promise.all([
    AcademicSession.findOne({ _id: academicSessionId, schoolId }),
    ClassModel.findOne({ _id: classId, schoolId }),
    Section.findOne({ _id: sectionId, schoolId }),
    Period.findOne({ _id: periodId, schoolId, status: 'active' }),
    Subject.findOne({ _id: subjectId, schoolId }),
    Teacher.findOne({ _id: teacherId, schoolId, status: { $ne: 'Archived' } }),
  ]);

  if (!session) return { error: 'Academic session not found in this school.', status: 404 };
  if (!cls) return { error: 'Class not found in this school.', status: 404 };
  if (!section) return { error: 'Section not found in this school.', status: 404 };
  if (String(section.classId) !== String(cls._id)) {
    return { error: 'Selected section does not belong to the selected class.', status: 400 };
  }
  if (!period) return { error: 'Active period not found in this school.', status: 404 };
  if (period.isBreak) {
    return { error: 'Cannot assign classes or teachers to a break/lunch period.', status: 400 };
  }
  if (Array.isArray(period.workingDays) && period.workingDays.length > 0 && !period.workingDays.includes(normalizedDay)) {
    return {
      error: `${normalizedDay} is not a configured working day for period "${period.name}".`,
      status: 400,
    };
  }
  if (!subject) return { error: 'Subject not found in this school.', status: 404 };
  if (Array.isArray(subject.classIds) && subject.classIds.length > 0 && !subject.classIds.some((c) => String(c) === String(cls._id))) {
    return { error: `Subject "${subject.name}" is not mapped to class "${cls.name}".`, status: 400 };
  }
  if (!teacher) return { error: 'Active teacher not found in this school.', status: 404 };

  // Validate teacher is actually assigned to this class & subject (and section if restricted)
  const assignments = await getActiveTeacherAssignments(teacher._id, schoolId, session._id);
  const isAssigned = matchesTeacherAssignment(assignments, {
    classId: cls._id,
    sectionId: section._id,
    subjectId: subject._id,
  });
  if (!isAssigned) {
    return {
      error: `Teacher ${teacher.firstName} ${teacher.lastName} is not assigned to ${subject.name} for ${cls.name}-${section.name} in session ${session.name}. Assign them in Academic → Teacher Assignments first.`,
      status: 400,
    };
  }

  // Conflict detection (explicit human-readable messages before unique index safety net)
  const baseConflict = {
    schoolId,
    academicSessionId: session._id,
    dayOfWeek: normalizedDay,
    periodId: period._id,
  };
  if (excludeId) baseConflict._id = { $ne: excludeId };

  const normalizedRoom = String(roomNumber || '').trim().toUpperCase();

  const [classConflict, teacherConflict, roomConflict] = await Promise.all([
    Timetable.findOne({ ...baseConflict, classId: cls._id, sectionId: section._id }),
    Timetable.findOne({ ...baseConflict, teacherId: teacher._id }),
    normalizedRoom ? Timetable.findOne({ ...baseConflict, roomNumber: normalizedRoom }) : null,
  ]);

  if (classConflict) {
    return {
      error: `Conflict: ${cls.name}-${section.name} already has a subject scheduled on ${normalizedDay} during ${period.name}.`,
      status: 409,
    };
  }
  if (teacherConflict) {
    return {
      error: `Conflict: ${teacher.firstName} ${teacher.lastName} is already teaching another class on ${normalizedDay} during ${period.name}.`,
      status: 409,
    };
  }
  if (roomConflict) {
    return {
      error: `Conflict: Classroom "${normalizedRoom}" is already occupied on ${normalizedDay} during ${period.name}.`,
      status: 409,
    };
  }

  return {
    normalizedDay,
    normalizedRoom,
    session,
    cls,
    section,
    period,
    subject,
    teacher,
  };
}

async function createTimetableEntry(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const check = await validateTimetableReferences(scope.schoolId, req.body || {});
    if (check.error) {
      return res.status(check.status).json({ success: false, message: check.error });
    }

    const entry = await Timetable.create({
      academicSessionId: check.session._id,
      classId: check.cls._id,
      sectionId: check.section._id,
      dayOfWeek: check.normalizedDay,
      periodId: check.period._id,
      subjectId: check.subject._id,
      teacherId: check.teacher._id,
      roomNumber: check.normalizedRoom,
      isPublished: Boolean(req.body.isPublished),
      notes: String(req.body.notes || '').trim().slice(0, 300),
      schoolId: scope.schoolId,
      createdBy: req.user._id,
    });

    const populated = await Timetable.findById(entry._id).populate(POPULATE_FIELDS);
    return res.status(201).json({
      success: true,
      message: 'Timetable entry created successfully.',
      data: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Timetable conflict detected (duplicate class, teacher, or room slot).');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to create timetable entry.' });
  }
}

async function listTimetable(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = { schoolId: scope.schoolId };
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = req.query.academicSessionId;
    }
    if (req.query.classId && isValidObjectId(req.query.classId)) {
      filter.classId = req.query.classId;
    }
    if (req.query.sectionId && isValidObjectId(req.query.sectionId)) {
      filter.sectionId = req.query.sectionId;
    }
    if (req.query.teacherId && isValidObjectId(req.query.teacherId)) {
      filter.teacherId = req.query.teacherId;
    }
    if (req.query.dayOfWeek) {
      const day = normalizeDayOfWeek(req.query.dayOfWeek);
      if (day) filter.dayOfWeek = day;
    }

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher) return res.status(200).json({ success: true, data: [], pagination: paginationMeta(0, 1, 50, 0) });
      filter.teacherId = teacher._id;
    } else if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      const classIds = students.map((s) => s.classRef).filter(Boolean);
      const sectionIds = students.map((s) => s.sectionRef).filter(Boolean);
      if (!classIds.length) {
        return res.status(200).json({ success: true, data: [], pagination: paginationMeta(0, 1, 50, 0) });
      }
      filter.classId = { $in: classIds };
      if (sectionIds.length) filter.sectionId = { $in: sectionIds };
    }

    const { page, limit, skip } = getPagination({ page: req.query.page, limit: req.query.limit || 100 });
    const [entries, total] = await Promise.all([
      Timetable.find(filter).populate(POPULATE_FIELDS).sort({ dayOfWeek: 1, createdAt: 1 }).skip(skip).limit(limit),
      Timetable.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: entries,
      pagination: paginationMeta(total, page, limit, entries.length),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load timetable.' });
  }
}

async function getTimetableById(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid timetable entry ID.' });
    }

    const entry = await Timetable.findOne({ _id: req.params.id, schoolId: scope.schoolId }).populate(POPULATE_FIELDS);
    if (!entry) return res.status(404).json({ success: false, message: 'Timetable entry not found.' });

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(entry.teacherId._id) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to this timetable entry.' });
      }
    } else if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      const allowed = students.some(
        (s) => String(s.classRef) === String(entry.classId._id) && String(s.sectionRef) === String(entry.sectionId._id)
      );
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'Access denied to this timetable entry.' });
      }
    }

    return res.status(200).json({ success: true, data: entry });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load timetable entry.' });
  }
}

async function updateTimetableEntry(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid timetable entry ID.' });
    }

    const entry = await Timetable.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!entry) return res.status(404).json({ success: false, message: 'Timetable entry not found.' });

    if (entry.isPublished && req.body.allowEditPublished !== true) {
      return res.status(409).json({
        success: false,
        message: 'Published timetable entries must be unpublished before editing.',
      });
    }

    const merged = {
      academicSessionId: req.body.academicSessionId || entry.academicSessionId,
      classId: req.body.classId || entry.classId,
      sectionId: req.body.sectionId || entry.sectionId,
      dayOfWeek: req.body.dayOfWeek || entry.dayOfWeek,
      periodId: req.body.periodId || entry.periodId,
      subjectId: req.body.subjectId || entry.subjectId,
      teacherId: req.body.teacherId || entry.teacherId,
      roomNumber: req.body.roomNumber !== undefined ? req.body.roomNumber : entry.roomNumber,
    };

    const check = await validateTimetableReferences(scope.schoolId, merged, entry._id);
    if (check.error) {
      return res.status(check.status).json({ success: false, message: check.error });
    }

    entry.academicSessionId = check.session._id;
    entry.classId = check.cls._id;
    entry.sectionId = check.section._id;
    entry.dayOfWeek = check.normalizedDay;
    entry.periodId = check.period._id;
    entry.subjectId = check.subject._id;
    entry.teacherId = check.teacher._id;
    entry.roomNumber = check.normalizedRoom;
    if (req.body.isPublished !== undefined) entry.isPublished = Boolean(req.body.isPublished);
    if (req.body.notes !== undefined) entry.notes = String(req.body.notes).trim().slice(0, 300);

    await entry.save();
    const populated = await Timetable.findById(entry._id).populate(POPULATE_FIELDS);
    return res.status(200).json({
      success: true,
      message: 'Timetable entry updated successfully.',
      data: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Timetable conflict detected (duplicate class, teacher, or room slot).');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to update timetable entry.' });
  }
}

async function deleteTimetableEntry(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid timetable entry ID.' });
    }

    const entry = await Timetable.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!entry) return res.status(404).json({ success: false, message: 'Timetable entry not found.' });

    if (entry.isPublished) {
      return res.status(409).json({
        success: false,
        message: 'Cannot delete a published timetable entry. Unpublish it first.',
      });
    }

    await entry.deleteOne();
    return res.status(200).json({ success: true, message: 'Timetable entry deleted successfully.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to delete timetable entry.' });
  }
}

async function getClassTimetable(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const { classId } = req.params;
    if (!isValidObjectId(classId)) {
      return res.status(400).json({ success: false, message: 'Invalid classId.' });
    }

    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      if (!students.some((s) => String(s.classRef) === String(classId))) {
        return res.status(403).json({ success: false, message: 'Access denied to this class timetable.' });
      }
    }

    const filter = { schoolId: scope.schoolId, classId };
    if (req.query.sectionId && isValidObjectId(req.query.sectionId)) filter.sectionId = req.query.sectionId;
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = req.query.academicSessionId;
    }

    const [entries, periods] = await Promise.all([
      Timetable.find(filter).populate(POPULATE_FIELDS).sort({ dayOfWeek: 1 }),
      Period.find({ schoolId: scope.schoolId, status: 'active' }).sort({ periodNumber: 1 }),
    ]);

    return res.status(200).json({ success: true, data: entries, periods });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to fetch class timetable.' });
  }
}

async function getTeacherTimetable(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    let { teacherId } = req.params;
    if (teacherId === 'me' && req.user.role === ROLES.TEACHER) {
      const selfTeacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!selfTeacher) return res.status(404).json({ success: false, message: 'No teacher profile linked to your account.' });
      teacherId = String(selfTeacher._id);
    }

    if (!isValidObjectId(teacherId)) {
      return res.status(400).json({ success: false, message: 'Invalid teacherId.' });
    }

    if (req.user.role === ROLES.TEACHER) {
      const selfTeacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!selfTeacher || String(selfTeacher._id) !== String(teacherId)) {
        return res.status(403).json({ success: false, message: 'Teachers can view only their own timetable.' });
      }
    } else if (![ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied to teacher timetable.' });
    }

    const filter = { schoolId: scope.schoolId, teacherId };
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = req.query.academicSessionId;
    }

    const [entries, periods] = await Promise.all([
      Timetable.find(filter).populate(POPULATE_FIELDS),
      Period.find({ schoolId: scope.schoolId, status: 'active' }).sort({ periodNumber: 1 }),
    ]);

    return res.status(200).json({ success: true, data: entries, periods });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to fetch teacher timetable.' });
  }
}

async function getStudentTimetable(req, res) {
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
        return res.status(403).json({ success: false, message: 'Access denied to this student timetable.' });
      }
    }

    const student = await Student.findOne({ _id: studentId, schoolId: scope.schoolId, isDeleted: false });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found.' });
    if (!student.classRef || !student.sectionRef) {
      return res.status(200).json({ success: true, student, data: [], periods: [] });
    }

    const filter = {
      schoolId: scope.schoolId,
      classId: student.classRef,
      sectionId: student.sectionRef,
    };
    if (student.academicSessionRef) filter.academicSessionId = student.academicSessionRef;
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = req.query.academicSessionId;
    }

    const [entries, periods] = await Promise.all([
      Timetable.find(filter).populate(POPULATE_FIELDS),
      Period.find({ schoolId: scope.schoolId, status: 'active' }).sort({ periodNumber: 1 }),
    ]);

    return res.status(200).json({
      success: true,
      student: {
        id: student._id,
        fullName: `${student.firstName} ${student.lastName}`.trim(),
        admissionNumber: student.admissionNumber,
        classId: student.classId,
        sectionId: student.sectionId,
      },
      data: entries,
      periods,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to fetch student timetable.' });
  }
}

module.exports = {
  validateTimetableReferences,
  createTimetableEntry,
  listTimetable,
  getTimetableById,
  updateTimetableEntry,
  deleteTimetableEntry,
  getClassTimetable,
  getTeacherTimetable,
  getStudentTimetable,
};
