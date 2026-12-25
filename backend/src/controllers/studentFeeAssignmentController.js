const StudentFeeAssignment = require('../models/StudentFeeAssignment');
const FeeStructure = require('../models/FeeStructure');
const Student = require('../models/Student');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const { isValidObjectId, getPagination, paginationMeta, handleMongooseError } = require('../utils/schoolScope');
const { resolveFeeSchoolId } = require('../utils/feeScope');

async function assignIndividual(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { studentId, feeStructureId } = req.body || {};
    if (!isValidObjectId(studentId) || !isValidObjectId(feeStructureId)) {
      return res.status(400).json({ success: false, message: 'Valid studentId and feeStructureId are required.' });
    }

    const [student, structure] = await Promise.all([
      Student.findOne({ _id: studentId, schoolId, isDeleted: false }),
      FeeStructure.findOne({ _id: feeStructureId, schoolId, status: 'active' }),
    ]);
    if (!student) return res.status(404).json({ success: false, message: 'Student not found in this school.' });
    if (!structure) return res.status(404).json({ success: false, message: 'Active fee structure not found in this school.' });

    const assignment = await StudentFeeAssignment.create({
      studentId: student._id,
      feeStructureId: structure._id,
      academicSessionId: structure.academicSessionId,
      schoolId,
      assignedDate: new Date(),
      status: 'active',
      createdBy: req.user._id,
    });

    const populated = await StudentFeeAssignment.findById(assignment._id)
      .populate('studentId', 'firstName lastName admissionNumber classId sectionId')
      .populate('feeStructureId', 'name dueDate feeItems')
      .populate('academicSessionId', 'name');

    return res.status(201).json({ success: true, message: 'Fee structure assigned to student.', assignment: populated });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'This fee structure is already assigned to the student for this session.');
    if (handled) return handled;
    return next(err);
  }
}

async function assignBulk(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { feeStructureId, classId, sectionId = null, studentIds = null } = req.body || {};
    if (!isValidObjectId(feeStructureId)) {
      return res.status(400).json({ success: false, message: 'Valid feeStructureId is required.' });
    }

    const structure = await FeeStructure.findOne({ _id: feeStructureId, schoolId, status: 'active' });
    if (!structure) return res.status(404).json({ success: false, message: 'Active fee structure not found.' });

    let students = [];
    if (Array.isArray(studentIds) && studentIds.length) {
      if (studentIds.some((id) => !isValidObjectId(String(id)))) {
        return res.status(400).json({ success: false, message: 'One or more studentIds are invalid.' });
      }
      students = await Student.find({ _id: { $in: studentIds }, schoolId, isDeleted: false, status: 'Active' }).select('_id');
    } else if (isValidObjectId(classId)) {
      const cls = await ClassModel.findOne({ _id: classId, schoolId });
      if (!cls) return res.status(404).json({ success: false, message: 'Class not found in this school.' });
      const stuFilter = { schoolId, isDeleted: false, status: 'Active', classId: cls.name };
      if (sectionId && isValidObjectId(sectionId)) {
        const sec = await Section.findOne({ _id: sectionId, schoolId, classId: cls._id });
        if (!sec) return res.status(400).json({ success: false, message: 'Section does not belong to selected class.' });
        stuFilter.sectionId = sec.name;
      }
      students = await Student.find(stuFilter).select('_id');
    } else {
      return res.status(400).json({ success: false, message: 'Provide either studentIds or a valid classId.' });
    }

    if (!students.length) {
      return res.status(404).json({ success: false, message: 'No active students found matching selection.' });
    }

    const existing = await StudentFeeAssignment.find({
      schoolId,
      feeStructureId: structure._id,
      academicSessionId: structure.academicSessionId,
      studentId: { $in: students.map((s) => s._id) },
    }).select('studentId');
    const existingSet = new Set(existing.map((e) => e.studentId.toString()));

    const toInsert = students
      .filter((s) => !existingSet.has(s._id.toString()))
      .map((s) => ({
        studentId: s._id,
        feeStructureId: structure._id,
        academicSessionId: structure.academicSessionId,
        schoolId,
        assignedDate: new Date(),
        status: 'active',
        createdBy: req.user._id,
      }));

    if (toInsert.length > 0) {
      await StudentFeeAssignment.insertMany(toInsert, { ordered: false });
    }

    return res.status(201).json({
      success: true,
      message: `Assigned to ${toInsert.length} student(s). Skipped ${existingSet.size} duplicate(s).`,
      assignedCount: toInsert.length,
      skippedDuplicates: existingSet.size,
    });
  } catch (err) {
    return next(err);
  }
}

async function getAssignments(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const filter = { schoolId };
    if (req.query.studentId && isValidObjectId(req.query.studentId)) filter.studentId = req.query.studentId;
    if (req.query.feeStructureId && isValidObjectId(req.query.feeStructureId)) filter.feeStructureId = req.query.feeStructureId;
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) filter.academicSessionId = req.query.academicSessionId;

    const { page, limit, skip } = getPagination(req.query);
    const [total, assignments] = await Promise.all([
      StudentFeeAssignment.countDocuments(filter),
      StudentFeeAssignment.find(filter)
        .populate('studentId', 'firstName lastName admissionNumber classId sectionId')
        .populate('feeStructureId', 'name dueDate feeItems lateFeeSettings classId sectionId')
        .populate('academicSessionId', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);
    return res.status(200).json({ success: true, assignments, pagination: paginationMeta(total, page, limit, assignments.length) });
  } catch (err) {
    return next(err);
  }
}

async function getAssignmentById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const assignment = await StudentFeeAssignment.findOne({ _id: req.params.id, schoolId })
      .populate('studentId', 'firstName lastName admissionNumber classId sectionId')
      .populate('feeStructureId')
      .populate('academicSessionId', 'name');
    if (!assignment) return res.status(404).json({ success: false, message: 'Fee assignment not found.' });
    return res.status(200).json({ success: true, assignment });
  } catch (err) {
    return next(err);
  }
}

module.exports = { assignIndividual, assignBulk, getAssignments, getAssignmentById };
