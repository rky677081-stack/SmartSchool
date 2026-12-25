const mongoose = require('mongoose');
const Subject = require('../models/Subject');
const AcademicSession = require('../models/AcademicSession');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');

async function validateSchoolClassAndSectionIds({ schoolId, classIds, sectionIds }) {
  const validClassIds = [];
  if (Array.isArray(classIds) && classIds.length) {
    const unique = [...new Set(classIds.map(String))];
    if (unique.some((id) => !isValidObjectId(id))) {
      return { error: 'One or more classIds are invalid.' };
    }
    const found = await ClassModel.find({ _id: { $in: unique }, schoolId }).select('_id');
    if (found.length !== unique.length) {
      return { error: 'One or more selected classes do not belong to this school.' };
    }
    validClassIds.push(...found.map((c) => c._id));
  }

  const validSectionIds = [];
  if (Array.isArray(sectionIds) && sectionIds.length) {
    const unique = [...new Set(sectionIds.map(String))];
    if (unique.some((id) => !isValidObjectId(id))) {
      return { error: 'One or more sectionIds are invalid.' };
    }
    const found = await Section.find({ _id: { $in: unique }, schoolId }).select('_id');
    if (found.length !== unique.length) {
      return { error: 'One or more selected sections do not belong to this school.' };
    }
    validSectionIds.push(...found.map((s) => s._id));
  }

  return { validClassIds, validSectionIds, error: null };
}

async function createSubject(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const academicSessionId = req.body && req.body.academicSessionId ? String(req.body.academicSessionId).trim() : '';
    if (!isValidObjectId(academicSessionId)) {
      return res.status(400).json({ success: false, message: 'A valid academicSessionId is required.' });
    }

    const session = await AcademicSession.findOne({ _id: academicSessionId, schoolId });
    if (!session) {
      return res.status(404).json({ success: false, message: 'Academic session not found in this school.' });
    }

    const refCheck = await validateSchoolClassAndSectionIds({
      schoolId,
      classIds: req.body.classIds,
      sectionIds: req.body.sectionIds,
    });
    if (refCheck.error) {
      return res.status(400).json({ success: false, message: refCheck.error });
    }

    const maximumMarks = req.body.maximumMarks !== undefined ? Number(req.body.maximumMarks) : 100;
    const passingMarks = req.body.passingMarks !== undefined ? Number(req.body.passingMarks) : 33;

    if (passingMarks > maximumMarks) {
      return res.status(400).json({ success: false, message: 'Passing marks cannot exceed maximum marks.' });
    }

    const subject = await Subject.create({
      name: req.body.name,
      code: req.body.code,
      description: req.body.description || '',
      subjectType: req.body.subjectType || 'compulsory',
      maximumMarks,
      passingMarks,
      classIds: refCheck.validClassIds,
      sectionIds: refCheck.validSectionIds,
      schoolId,
      academicSessionId: session._id,
      status: req.body.status || 'active',
    });

    const populated = await Subject.findById(subject._id)
      .populate('academicSessionId', 'name status')
      .populate('classIds', 'name numericLevel');

    return res.status(201).json({
      success: true,
      message: 'Subject created successfully.',
      subject: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A subject with this code already exists in the selected session.');
    if (handled) return handled;
    return next(err);
  }
}

async function getSubjects(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) {
      filter.academicSessionId = new mongoose.Types.ObjectId(req.query.academicSessionId);
    }
    if (req.query.subjectType && Subject.TYPES.includes(req.query.subjectType)) {
      filter.subjectType = req.query.subjectType;
    }
    if (req.query.classId && isValidObjectId(req.query.classId)) {
      filter.classIds = new mongoose.Types.ObjectId(req.query.classId);
    }
    if (req.query.status && Subject.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.q && String(req.query.q).trim()) {
      const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
      filter.$or = [{ name: rx }, { code: rx }];
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, subjects] = await Promise.all([
      Subject.countDocuments(filter),
      Subject.find(filter)
        .populate('academicSessionId', 'name status')
        .populate('classIds', 'name numericLevel')
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      subjects,
      pagination: paginationMeta(total, page, limit, subjects.length),
    });
  } catch (err) {
    return next(err);
  }
}

async function getSubjectById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid subject ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const subject = await Subject.findOne(filter)
      .populate('academicSessionId', 'name status')
      .populate('classIds', 'name numericLevel')
      .populate('sectionIds', 'name');
    if (!subject) return res.status(404).json({ success: false, message: 'Subject not found.' });

    return res.status(200).json({ success: true, subject });
  } catch (err) {
    return next(err);
  }
}

async function updateSubject(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid subject ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const subject = await Subject.findOne(filter);
    if (!subject) return res.status(404).json({ success: false, message: 'Subject not found.' });

    if (req.body.name !== undefined) subject.name = req.body.name;
    if (req.body.code !== undefined) subject.code = req.body.code;
    if (req.body.description !== undefined) subject.description = req.body.description;
    if (req.body.subjectType !== undefined) subject.subjectType = req.body.subjectType;
    if (req.body.maximumMarks !== undefined) subject.maximumMarks = Number(req.body.maximumMarks);
    if (req.body.passingMarks !== undefined) subject.passingMarks = Number(req.body.passingMarks);
    if (req.body.status !== undefined) subject.status = req.body.status;

    if (subject.passingMarks > subject.maximumMarks) {
      return res.status(400).json({ success: false, message: 'Passing marks cannot exceed maximum marks.' });
    }

    if (req.body.classIds !== undefined || req.body.sectionIds !== undefined) {
      const refCheck = await validateSchoolClassAndSectionIds({
        schoolId: subject.schoolId,
        classIds: req.body.classIds !== undefined ? req.body.classIds : subject.classIds,
        sectionIds: req.body.sectionIds !== undefined ? req.body.sectionIds : subject.sectionIds,
      });
      if (refCheck.error) {
        return res.status(400).json({ success: false, message: refCheck.error });
      }
      if (req.body.classIds !== undefined) subject.classIds = refCheck.validClassIds;
      if (req.body.sectionIds !== undefined) subject.sectionIds = refCheck.validSectionIds;
    }

    await subject.save();
    const populated = await Subject.findById(subject._id)
      .populate('academicSessionId', 'name status')
      .populate('classIds', 'name numericLevel');

    return res.status(200).json({
      success: true,
      message: 'Subject updated successfully.',
      subject: populated,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A subject with this code already exists in the selected session.');
    if (handled) return handled;
    return next(err);
  }
}

async function deleteSubject(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid subject ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const subject = await Subject.findOneAndDelete(filter);
    if (!subject) return res.status(404).json({ success: false, message: 'Subject not found.' });

    return res.status(200).json({ success: true, message: 'Subject deleted successfully.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createSubject,
  getSubjects,
  getSubjectById,
  updateSubject,
  deleteSubject,
};
