const mongoose = require('mongoose');
const ClassModel = require('../models/Class');
const AcademicSession = require('../models/AcademicSession');
const Section = require('../models/Section');
const Teacher = require('../models/Teacher');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');

async function createClass(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const academicSessionId = req.body && req.body.academicSessionId ? String(req.body.academicSessionId).trim() : '';
    if (!isValidObjectId(academicSessionId)) {
      return res.status(400).json({ success: false, message: 'A valid academicSessionId is required.' });
    }

    // Verify academic session belongs to the same school
    const session = await AcademicSession.findOne({ _id: academicSessionId, schoolId });
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Academic session not found in this school.',
      });
    }

    let classTeacherId = null;
    if (req.body.classTeacherId) {
      const tid = String(req.body.classTeacherId).trim();
      if (!isValidObjectId(tid)) {
        return res.status(400).json({ success: false, message: 'Invalid classTeacherId format.' });
      }
      const teacher = await Teacher.findOne({ _id: tid, schoolId, isArchived: false });
      if (!teacher) {
        return res.status(404).json({ success: false, message: 'Class teacher not found in this school.' });
      }
      classTeacherId = teacher._id;
    }

    const cls = await ClassModel.create({
      name: req.body.name,
      numericLevel: Number(req.body.numericLevel),
      description: req.body.description || '',
      schoolId,
      academicSessionId: session._id,
      classTeacherId,
      capacity: req.body.capacity !== undefined ? Number(req.body.capacity) : 40,
      status: req.body.status || 'active',
    });

    const populated = await ClassModel.findById(cls._id)
      .populate('academicSessionId', 'name status isCurrent')
      .populate('classTeacherId', 'firstName lastName employeeId');

    return res.status(201).json({
      success: true,
      message: 'Class created successfully.',
      classItem: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A class with this name already exists in the selected session.');
    if (handled) return handled;
    return next(err);
  }
}

async function getClasses(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }
    if (req.query.status && ClassModel.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.q && String(req.query.q).trim()) {
      filter.name = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, classes] = await Promise.all([
      ClassModel.countDocuments(filter),
      ClassModel.find(filter)
        .populate('academicSessionId', 'name status isCurrent')
        .populate('classTeacherId', 'firstName lastName employeeId')
        .sort({ numericLevel: 1, name: 1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      classes,
      pagination: paginationMeta(total, page, limit, classes.length),
    });
  } catch (err) {
    return next(err);
  }
}

async function getClassById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid class ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const classItem = await ClassModel.findOne(filter)
      .populate('academicSessionId', 'name status isCurrent')
      .populate('classTeacherId', 'firstName lastName employeeId');

    if (!classItem) return res.status(404).json({ success: false, message: 'Class not found.' });

    const sections = await Section.find({ classId: classItem._id, schoolId: classItem.schoolId }).sort({ name: 1 });
    return res.status(200).json({ success: true, classItem, sections });
  } catch (err) {
    return next(err);
  }
}

async function updateClass(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid class ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const classItem = await ClassModel.findOne(filter);
    if (!classItem) return res.status(404).json({ success: false, message: 'Class not found.' });

    if (req.body.name !== undefined) classItem.name = req.body.name;
    if (req.body.numericLevel !== undefined) classItem.numericLevel = Number(req.body.numericLevel);
    if (req.body.description !== undefined) classItem.description = req.body.description;
    if (req.body.capacity !== undefined) classItem.capacity = Number(req.body.capacity);
    if (req.body.status !== undefined) classItem.status = req.body.status;

    if (req.body.classTeacherId !== undefined) {
      if (!req.body.classTeacherId) {
        classItem.classTeacherId = null;
      } else if (!isValidObjectId(req.body.classTeacherId)) {
        return res.status(400).json({ success: false, message: 'Invalid classTeacherId format.' });
      } else {
        const teacher = await Teacher.findOne({
          _id: req.body.classTeacherId,
          schoolId: classItem.schoolId,
          isArchived: false,
        });
        if (!teacher) {
          return res.status(404).json({ success: false, message: 'Class teacher not found in this school.' });
        }
        classItem.classTeacherId = teacher._id;
      }
    }

    await classItem.save();
    const populated = await ClassModel.findById(classItem._id)
      .populate('academicSessionId', 'name status isCurrent')
      .populate('classTeacherId', 'firstName lastName employeeId');

    return res.status(200).json({
      success: true,
      message: 'Class updated successfully.',
      classItem: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A class with this name already exists in the selected session.');
    if (handled) return handled;
    return next(err);
  }
}

async function deleteClass(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid class ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const classItem = await ClassModel.findOne(filter);
    if (!classItem) return res.status(404).json({ success: false, message: 'Class not found.' });

    const sectionCount = await Section.countDocuments({ classId: classItem._id, schoolId: classItem.schoolId });
    if (sectionCount > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete class while sections exist. Remove its sections first.',
      });
    }

    await classItem.deleteOne();
    return res.status(200).json({ success: true, message: 'Class deleted successfully.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createClass,
  getClasses,
  getClassById,
  updateClass,
  deleteClass,
};
