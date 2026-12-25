const mongoose = require('mongoose');
const TeacherAssignment = require('../models/TeacherAssignment');
const Teacher = require('../models/Teacher');
const User = require('../models/User');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const AcademicSession = require('../models/AcademicSession');
const {
  isValidObjectId,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');

/**
 * Syncs active TeacherAssignment records back to Teacher.assignedClasses
 * and linked User.assignedClasses so Parts 4 & 5 stay completely aligned.
 */
async function syncTeacherAssignments(teacherId) {
  const teacher = await Teacher.findById(teacherId);
  if (!teacher) return;

  const active = await TeacherAssignment.find({ teacherId, status: 'active' })
    .populate('classId', 'name')
    .populate('sectionId', 'name')
    .populate('subjectId', 'name')
    .populate('academicSessionId', 'name');

  const classMap = new Map();
  const subjectsList = [];

  active.forEach((a) => {
    const className = a.classId ? a.classId.name : '';
    const sectionName = a.sectionId ? a.sectionId.name : '';
    const sessionName = a.academicSessionId ? a.academicSessionId.name : '2026-2027';

    if (className) {
      const key = `${className}__${sectionName}`;
      const existing = classMap.get(key);
      if (!existing) {
        classMap.set(key, {
          classId: className,
          sectionId: sectionName || 'ALL',
          isClassTeacher: Boolean(a.isClassTeacher),
          academicSession: sessionName,
        });
      } else if (a.isClassTeacher) {
        existing.isClassTeacher = true;
      }
    }

    if (a.subjectId && a.subjectId.name && className) {
      subjectsList.push({
        subjectName: a.subjectId.name,
        classId: className,
        sectionId: sectionName,
      });
    }
  });

  const classesList = [...classMap.values()];
  teacher.assignedClasses = classesList;
  teacher.assignedSubjects = subjectsList;
  await teacher.save();

  if (teacher.userId) {
    await User.findByIdAndUpdate(teacher.userId, {
      assignedClasses: classesList.map((c) => ({
        classId: c.classId,
        sectionId: c.sectionId === 'ALL' ? '' : c.sectionId,
        isClassTeacher: c.isClassTeacher,
      })),
    });
  }
}

async function verifySameSchoolRefs({ schoolId, teacherId, classId, sectionId, subjectId, academicSessionId }) {
  if (!isValidObjectId(teacherId) || !isValidObjectId(classId) || !isValidObjectId(academicSessionId)) {
    return { error: 'Valid teacherId, classId, and academicSessionId are required.' };
  }

  const [teacher, classItem, session] = await Promise.all([
    Teacher.findOne({ _id: teacherId, schoolId, isArchived: false }),
    ClassModel.findOne({ _id: classId, schoolId }),
    AcademicSession.findOne({ _id: academicSessionId, schoolId }),
  ]);

  if (!teacher) return { error: 'Teacher not found in this school (or archived).' };
  if (!classItem) return { error: 'Class not found in this school.' };
  if (!session) return { error: 'Academic session not found in this school.' };

  let section = null;
  if (sectionId) {
    if (!isValidObjectId(sectionId)) return { error: 'Invalid sectionId format.' };
    section = await Section.findOne({ _id: sectionId, schoolId, classId: classItem._id });
    if (!section) return { error: 'Section does not belong to the selected class and school.' };
  }

  let subject = null;
  if (subjectId) {
    if (!isValidObjectId(subjectId)) return { error: 'Invalid subjectId format.' };
    subject = await Subject.findOne({ _id: subjectId, schoolId });
    if (!subject) return { error: 'Subject not found in this school.' };
  }

  return { teacher, classItem, section, subject, session, error: null };
}

async function createAssignment(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { teacherId, classId, sectionId = null, subjectId = null, academicSessionId, isClassTeacher = false } =
      req.body || {};

    const check = await verifySameSchoolRefs({
      schoolId,
      teacherId,
      classId,
      sectionId: sectionId || null,
      subjectId: subjectId || null,
      academicSessionId,
    });
    if (check.error) {
      return res.status(400).json({ success: false, message: check.error });
    }

    // Explicit conflict check for class teacher assignment
    if (isClassTeacher) {
      const existingCT = await TeacherAssignment.findOne({
        schoolId,
        academicSessionId: check.session._id,
        classId: check.classItem._id,
        sectionId: check.section ? check.section._id : null,
        isClassTeacher: true,
        status: 'active',
      });
      if (existingCT) {
        return res.status(409).json({
          success: false,
          message: 'A class teacher is already assigned to this class/section for the selected session.',
        });
      }
    }

    const assignment = await TeacherAssignment.create({
      teacherId: check.teacher._id,
      classId: check.classItem._id,
      sectionId: check.section ? check.section._id : null,
      subjectId: check.subject ? check.subject._id : null,
      academicSessionId: check.session._id,
      schoolId,
      isClassTeacher: Boolean(isClassTeacher),
      status: 'active',
    });

    if (Boolean(isClassTeacher) && !check.section) {
      await ClassModel.findByIdAndUpdate(check.classItem._id, { classTeacherId: check.teacher._id });
    }

    await syncTeacherAssignments(check.teacher._id);

    const populated = await TeacherAssignment.findById(assignment._id)
      .populate('teacherId', 'firstName lastName employeeId designation')
      .populate('classId', 'name numericLevel')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name code')
      .populate('academicSessionId', 'name status');

    return res.status(201).json({
      success: true,
      message: 'Teacher assignment created successfully.',
      assignment: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(
      res,
      err,
      'Duplicate or conflicting active teacher assignment detected.'
    );
    if (handled) return handled;
    return next(err);
  }
}

async function getAssignments(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }
    if (req.query.classId && isValidObjectId(req.query.classId)) {
      filter.classId = new mongoose.Types.ObjectId(req.query.classId);
    }
    if (req.query.teacherId && isValidObjectId(req.query.teacherId)) {
      filter.teacherId = new mongoose.Types.ObjectId(req.query.teacherId);
    }
    if (req.query.status && TeacherAssignment.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, assignments] = await Promise.all([
      TeacherAssignment.countDocuments(filter),
      TeacherAssignment.find(filter)
        .populate('teacherId', 'firstName lastName employeeId designation')
        .populate('classId', 'name numericLevel')
        .populate('sectionId', 'name')
        .populate('subjectId', 'name code')
        .populate('academicSessionId', 'name status')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      assignments,
      pagination: paginationMeta(total, page, limit, assignments.length),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateAssignment(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const assignment = await TeacherAssignment.findOne(filter);
    if (!assignment) return res.status(404).json({ success: false, message: 'Assignment not found.' });

    const nextIsClassTeacher =
      req.body.isClassTeacher !== undefined ? Boolean(req.body.isClassTeacher) : assignment.isClassTeacher;
    const nextStatus =
      req.body.status && TeacherAssignment.STATUSES.includes(req.body.status)
        ? req.body.status
        : assignment.status;

    if (nextIsClassTeacher && nextStatus === 'active') {
      const conflict = await TeacherAssignment.findOne({
        _id: { $ne: assignment._id },
        schoolId: assignment.schoolId,
        academicSessionId: assignment.academicSessionId,
        classId: assignment.classId,
        sectionId: assignment.sectionId,
        isClassTeacher: true,
        status: 'active',
      });
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: 'Another teacher is already assigned as class teacher for this class/section.',
        });
      }
    }

    assignment.isClassTeacher = nextIsClassTeacher;
    assignment.status = nextStatus;
    await assignment.save();

    await syncTeacherAssignments(assignment.teacherId);

    const populated = await TeacherAssignment.findById(assignment._id)
      .populate('teacherId', 'firstName lastName employeeId designation')
      .populate('classId', 'name numericLevel')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name code')
      .populate('academicSessionId', 'name status');

    return res.status(200).json({
      success: true,
      message: 'Teacher assignment updated successfully.',
      assignment: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Conflicting active assignment detected.');
    if (handled) return handled;
    return next(err);
  }
}

async function deleteAssignment(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const assignment = await TeacherAssignment.findOneAndDelete(filter);
    if (!assignment) return res.status(404).json({ success: false, message: 'Assignment not found.' });

    if (assignment.isClassTeacher && !assignment.sectionId) {
      await ClassModel.findOneAndUpdate(
        { _id: assignment.classId, classTeacherId: assignment.teacherId },
        { $set: { classTeacherId: null } }
      );
    }

    await syncTeacherAssignments(assignment.teacherId);

    return res.status(200).json({
      success: true,
      message: 'Teacher assignment removed successfully.',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createAssignment,
  getAssignments,
  updateAssignment,
  deleteAssignment,
  verifySameSchoolRefs,
};
