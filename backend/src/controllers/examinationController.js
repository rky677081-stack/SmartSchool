const mongoose = require('mongoose');
const Examination = require('../models/Examination');
const ExamResult = require('../models/ExamResult');
const AcademicSession = require('../models/AcademicSession');
const { ROLES } = require('../constants/roles');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');

async function createExamination(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { name, examType, academicSessionId, startDate, endDate, description = '' } = req.body || {};
    if (!isValidObjectId(academicSessionId)) {
      return res.status(400).json({ success: false, message: 'A valid academicSessionId is required.' });
    }

    const session = await AcademicSession.findOne({ _id: academicSessionId, schoolId });
    if (!session) {
      return res.status(404).json({ success: false, message: 'Academic session not found in this school.' });
    }

    const exam = await Examination.create({
      name,
      examType,
      academicSessionId: session._id,
      schoolId,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      description,
      status: 'draft',
      createdBy: req.user._id,
    });

    const populated = await Examination.findById(exam._id).populate('academicSessionId', 'name status isCurrent');
    return res.status(201).json({
      success: true,
      message: 'Examination created in draft mode.',
      examination: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'An examination with this name already exists in this session.');
    if (handled) return handled;
    return next(err);
  }
}

async function getExaminations(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    // Students & parents see only published examinations
    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      filter.status = 'published';
    } else if (req.query.status && Examination.CONSTANTS.EXAM_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }

    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }
    if (req.query.examType && Examination.CONSTANTS.EXAM_TYPES.includes(req.query.examType)) {
      filter.examType = req.query.examType;
    }
    if (req.query.q && String(req.query.q).trim()) {
      filter.name = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, examinations] = await Promise.all([
      Examination.countDocuments(filter),
      Examination.find(filter)
        .populate('academicSessionId', 'name status isCurrent')
        .populate('publishedBy', 'fullName')
        .sort({ startDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      examinations,
      pagination: paginationMeta(total, page, limit, examinations.length),
    });
  } catch (err) {
    return next(err);
  }
}

async function getExaminationById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid examination ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const examination = await Examination.findOne(filter)
      .populate('academicSessionId', 'name status isCurrent')
      .populate('publishedBy', 'fullName');

    if (!examination) return res.status(404).json({ success: false, message: 'Examination not found.' });
    if ((req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) && examination.status !== 'published') {
      return res.status(403).json({ success: false, message: 'Results for this examination are not published yet.' });
    }

    return res.status(200).json({ success: true, examination });
  } catch (err) {
    return next(err);
  }
}

async function updateExamination(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid examination ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const examination = await Examination.findOne(filter);
    if (!examination) return res.status(404).json({ success: false, message: 'Examination not found.' });

    if (examination.status === 'published') {
      return res.status(400).json({
        success: false,
        message: 'Published examinations cannot be modified directly.',
      });
    }

    if (req.body.name !== undefined) examination.name = req.body.name;
    if (req.body.examType !== undefined) examination.examType = req.body.examType;
    if (req.body.startDate !== undefined) examination.startDate = new Date(req.body.startDate);
    if (req.body.endDate !== undefined) examination.endDate = new Date(req.body.endDate);
    if (req.body.description !== undefined) examination.description = req.body.description;

    await examination.save();
    return res.status(200).json({
      success: true,
      message: 'Examination updated successfully.',
      examination,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'An examination with this name already exists in this session.');
    if (handled) return handled;
    return next(err);
  }
}

async function updateExaminationStatus(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid examination ID.' });
    }
    const status = req.body && req.body.status ? String(req.body.status).trim() : '';
    if (!['draft', 'scheduled', 'ongoing', 'completed'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be draft, scheduled, ongoing, or completed (use /publish to publish).',
      });
    }

    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const examination = await Examination.findOne(filter);
    if (!examination) return res.status(404).json({ success: false, message: 'Examination not found.' });

    if (examination.status === 'published') {
      return res.status(400).json({ success: false, message: 'Published examination status cannot be reverted.' });
    }

    examination.status = status;
    await examination.save();
    return res.status(200).json({
      success: true,
      message: `Examination status updated to ${status}.`,
      examination,
    });
  } catch (err) {
    return next(err);
  }
}

async function publishExamination(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid examination ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const examination = await Examination.findOne(filter);
    if (!examination) return res.status(404).json({ success: false, message: 'Examination not found.' });

    if (examination.status === 'published') {
      return res.status(400).json({ success: false, message: 'Examination is already published.' });
    }

    const resultCount = await ExamResult.countDocuments({
      schoolId: examination.schoolId,
      examinationId: examination._id,
    });
    if (resultCount === 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot publish an examination with no entered marks.',
      });
    }

    examination.status = 'published';
    examination.publishedBy = req.user._id;
    examination.publishedAt = new Date();
    await examination.save();

    return res.status(200).json({
      success: true,
      message: `Examination "${examination.name}" published (${resultCount} result(s) now visible).`,
      examination,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createExamination,
  getExaminations,
  getExaminationById,
  updateExamination,
  updateExaminationStatus,
  publishExamination,
};
