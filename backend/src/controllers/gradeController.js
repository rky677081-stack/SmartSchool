const mongoose = require('mongoose');
const GradeScale = require('../models/GradeScale');
const {
  isValidObjectId,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');
const { rangesOverlap, DEFAULT_GRADE_SCALE } = require('../utils/examUtils');

async function createGradeScale(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const gradeName = req.body.gradeName ? String(req.body.gradeName).trim().toUpperCase() : '';
    const minimumPercentage = Number(req.body.minimumPercentage);
    const maximumPercentage = Number(req.body.maximumPercentage);
    const academicSessionId =
      req.body.academicSessionId && isValidObjectId(req.body.academicSessionId)
        ? new mongoose.Types.ObjectId(req.body.academicSessionId)
        : null;

    if (!gradeName || !Number.isFinite(minimumPercentage) || !Number.isFinite(maximumPercentage)) {
      return res.status(400).json({ success: false, message: 'gradeName, minimumPercentage, and maximumPercentage are required.' });
    }
    if (maximumPercentage < minimumPercentage) {
      return res.status(400).json({ success: false, message: 'maximumPercentage must be >= minimumPercentage.' });
    }

    const existing = await GradeScale.find({ schoolId, academicSessionId });
    const overlap = existing.find((g) => rangesOverlap(minimumPercentage, maximumPercentage, g.minimumPercentage, g.maximumPercentage));
    if (overlap) {
      return res.status(409).json({
        success: false,
        message: `Percentage range overlaps with existing grade "${overlap.gradeName}" (${overlap.minimumPercentage}%–${overlap.maximumPercentage}%).`,
      });
    }

    const grade = await GradeScale.create({
      gradeName,
      minimumPercentage,
      maximumPercentage,
      remarks: req.body.remarks || '',
      schoolId,
      academicSessionId,
    });

    return res.status(201).json({ success: true, message: 'Grade scale added.', gradeScale: grade });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Grade name already exists for this school/session.');
    if (handled) return handled;
    return next(err);
  }
}

async function getGradeScales(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }

    const gradeScales = await GradeScale.find(filter).sort({ minimumPercentage: -1 });
    return res.status(200).json({
      success: true,
      gradeScales,
      defaultScale: gradeScales.length ? null : DEFAULT_GRADE_SCALE,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateGradeScale(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid grade scale ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const grade = await GradeScale.findOne(filter);
    if (!grade) return res.status(404).json({ success: false, message: 'Grade scale not found.' });

    const nextMin = req.body.minimumPercentage !== undefined ? Number(req.body.minimumPercentage) : grade.minimumPercentage;
    const nextMax = req.body.maximumPercentage !== undefined ? Number(req.body.maximumPercentage) : grade.maximumPercentage;

    if (nextMax < nextMin) {
      return res.status(400).json({ success: false, message: 'maximumPercentage must be >= minimumPercentage.' });
    }

    const siblings = await GradeScale.find({
      schoolId: grade.schoolId,
      academicSessionId: grade.academicSessionId,
      _id: { $ne: grade._id },
    });
    const overlap = siblings.find((g) => rangesOverlap(nextMin, nextMax, g.minimumPercentage, g.maximumPercentage));
    if (overlap) {
      return res.status(409).json({
        success: false,
        message: `Overlaps with existing grade "${overlap.gradeName}".`,
      });
    }

    if (req.body.gradeName !== undefined) grade.gradeName = String(req.body.gradeName).trim().toUpperCase();
    grade.minimumPercentage = nextMin;
    grade.maximumPercentage = nextMax;
    if (req.body.remarks !== undefined) grade.remarks = String(req.body.remarks).trim();
    await grade.save();

    return res.status(200).json({ success: true, message: 'Grade scale updated.', gradeScale: grade });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Duplicate grade name.');
    if (handled) return handled;
    return next(err);
  }
}

async function deleteGradeScale(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid grade scale ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const deleted = await GradeScale.findOneAndDelete(filter);
    if (!deleted) return res.status(404).json({ success: false, message: 'Grade scale not found.' });

    return res.status(200).json({ success: true, message: 'Grade scale deleted.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createGradeScale,
  getGradeScales,
  updateGradeScale,
  deleteGradeScale,
};
