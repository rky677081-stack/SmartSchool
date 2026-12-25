const mongoose = require('mongoose');
const Section = require('../models/Section');
const ClassModel = require('../models/Class');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');

async function createSection(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const classId = req.body && req.body.classId ? String(req.body.classId).trim() : '';
    if (!isValidObjectId(classId)) {
      return res.status(400).json({ success: false, message: 'A valid classId is required.' });
    }

    // Verify class belongs to the exact same school
    const classItem = await ClassModel.findOne({ _id: classId, schoolId });
    if (!classItem) {
      return res.status(404).json({ success: false, message: 'Class not found in this school.' });
    }

    const section = await Section.create({
      name: req.body.name,
      classId: classItem._id,
      academicSessionId: classItem.academicSessionId,
      schoolId,
      capacity: req.body.capacity !== undefined ? Number(req.body.capacity) : 40,
      status: req.body.status || 'active',
    });

    const populated = await Section.findById(section._id)
      .populate('classId', 'name numericLevel')
      .populate('academicSessionId', 'name status');

    return res.status(201).json({
      success: true,
      message: 'Section created successfully.',
      section: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A section with this name already exists in the selected class.');
    if (handled) return handled;
    return next(err);
  }
}

async function getSections(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.query.classId && isValidObjectId(req.query.classId)) {
      filter.classId = new mongoose.Types.ObjectId(req.query.classId);
    }
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }
    if (req.query.status && Section.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.q && String(req.query.q).trim()) {
      filter.name = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, sections] = await Promise.all([
      Section.countDocuments(filter),
      Section.find(filter)
        .populate('classId', 'name numericLevel')
        .populate('academicSessionId', 'name status')
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      sections,
      pagination: paginationMeta(total, page, limit, sections.length),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateSection(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid section ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const section = await Section.findOne(filter);
    if (!section) return res.status(404).json({ success: false, message: 'Section not found.' });

    if (req.body.name !== undefined) section.name = req.body.name;
    if (req.body.capacity !== undefined) section.capacity = Number(req.body.capacity);
    if (req.body.status !== undefined) section.status = req.body.status;

    await section.save();
    const populated = await Section.findById(section._id)
      .populate('classId', 'name numericLevel')
      .populate('academicSessionId', 'name status');

    return res.status(200).json({
      success: true,
      message: 'Section updated successfully.',
      section: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A section with this name already exists in the selected class.');
    if (handled) return handled;
    return next(err);
  }
}

async function deleteSection(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid section ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const section = await Section.findOneAndDelete(filter);
    if (!section) return res.status(404).json({ success: false, message: 'Section not found.' });

    return res.status(200).json({ success: true, message: 'Section deleted successfully.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createSection,
  getSections,
  updateSection,
  deleteSection,
};
