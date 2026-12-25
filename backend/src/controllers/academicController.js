const mongoose = require('mongoose');
const AcademicSession = require('../models/AcademicSession');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const TeacherAssignment = require('../models/TeacherAssignment');
const Student = require('../models/Student');
const { isValidObjectId, buildSchoolFilter } = require('../utils/schoolScope');

/**
 * GET /api/academic/stats
 * Real MongoDB statistics for the Academic Management dashboard.
 */
async function getAcademicStats(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    const sessionFilter = { ...filter };
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      sessionFilter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }

    const [
      totalSessions,
      currentSession,
      totalClasses,
      totalSections,
      totalSubjects,
      totalAssignments,
      enrollmentByClass,
    ] = await Promise.all([
      AcademicSession.countDocuments(filter),
      AcademicSession.findOne({ ...filter, isCurrent: true }).select('name status startDate endDate'),
      ClassModel.countDocuments(sessionFilter),
      Section.countDocuments(sessionFilter),
      Subject.countDocuments(sessionFilter),
      TeacherAssignment.countDocuments({ ...sessionFilter, status: 'active' }),
      Student.aggregate([
        { $match: { ...filter, isDeleted: false } },
        { $group: { _id: '$classId', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, className: '$_id', count: 1 } },
      ]),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalSessions,
        currentSession,
        totalClasses,
        totalSections,
        totalSubjects,
        totalAssignments,
        enrollmentByClass,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/academic/enroll-student
 * Assigns an existing Student to a validated Class + Section + AcademicSession
 * within the exact same school, preserving historical enrollmentHistory records.
 */
async function enrollStudent(req, res, next) {
  try {
    const { studentId, academicSessionId, classId, sectionId, rollNumber = '' } = req.body || {};

    if (
      !isValidObjectId(studentId) ||
      !isValidObjectId(academicSessionId) ||
      !isValidObjectId(classId) ||
      !isValidObjectId(sectionId)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Valid studentId, academicSessionId, classId, and sectionId are required.',
      });
    }

    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    const student = await Student.findOne({ ...filter, _id: studentId, isDeleted: false });
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found in your school.' });
    }

    const schoolId = student.schoolId;

    const [session, classItem, section] = await Promise.all([
      AcademicSession.findOne({ _id: academicSessionId, schoolId }),
      ClassModel.findOne({ _id: classId, schoolId, academicSessionId }),
      Section.findOne({ _id: sectionId, schoolId, classId }),
    ]);

    if (!session) {
      return res.status(404).json({ success: false, message: 'Academic session not found in this school.' });
    }
    if (!classItem) {
      return res.status(404).json({ success: false, message: 'Class does not belong to this school and session.' });
    }
    if (!section) {
      return res.status(404).json({ success: false, message: 'Section does not belong to this class and school.' });
    }

    // Prevent duplicate active enrollment in the exact same academic session
    const duplicateActive = (student.enrollmentHistory || []).find(
      (entry) =>
        entry.academicSessionId &&
        entry.academicSessionId.toString() === session._id.toString() &&
        entry.status === 'active'
    );
    if (duplicateActive) {
      return res.status(409).json({
        success: false,
        message: `Student already has an active enrollment in session "${session.name}".`,
      });
    }

    // Mark any prior active enrollment as completed (never overwrites history!)
    if (Array.isArray(student.enrollmentHistory)) {
      student.enrollmentHistory.forEach((entry) => {
        if (entry.status === 'active') {
          entry.status = 'completed';
        }
      });
    } else {
      student.enrollmentHistory = [];
    }

    student.enrollmentHistory.push({
      academicSessionId: session._id,
      academicSessionName: session.name,
      classRef: classItem._id,
      className: classItem.name,
      sectionRef: section._id,
      sectionName: section.name,
      rollNumber: String(rollNumber || '').trim(),
      status: 'active',
      enrolledAt: new Date(),
      enrolledBy: req.user._id,
    });

    // Keep current placement synced (preserves Part 4 string fields too!)
    student.academicSessionRef = session._id;
    student.classRef = classItem._id;
    student.sectionRef = section._id;
    student.academicSession = /^\d{4}-\d{4}$/.test(session.name) ? session.name : student.academicSession;
    student.classId = classItem.name;
    student.sectionId = section.name;
    if (rollNumber) student.rollNumber = String(rollNumber).trim();
    student.updatedBy = req.user._id;

    await student.save();

    return res.status(200).json({
      success: true,
      message: `Student enrolled in ${classItem.name} - Section ${section.name} (${session.name}).`,
      student: student.toSafeObject(),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAcademicStats,
  enrollStudent,
};
