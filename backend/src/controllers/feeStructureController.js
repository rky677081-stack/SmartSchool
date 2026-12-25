const mongoose = require('mongoose');
const FeeStructure = require('../models/FeeStructure');
const FeeCategory = require('../models/FeeCategory');
const AcademicSession = require('../models/AcademicSession');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const { isValidObjectId, escapeRegex, getPagination, paginationMeta, handleMongooseError } = require('../utils/schoolScope');
const { resolveFeeSchoolId } = require('../utils/feeScope');
const { roundMoney } = require('../utils/feeUtils');

async function validateFeeItems(schoolId, feeItems) {
  if (!Array.isArray(feeItems) || !feeItems.length) {
    return { error: 'At least one fee item is required.' };
  }
  const catIds = [...new Set(feeItems.map((i) => (i && i.categoryId ? String(i.categoryId).trim() : '')))];
  if (catIds.some((id) => !isValidObjectId(id))) {
    return { error: 'One or more fee item categoryIds are invalid.' };
  }

  const cats = await FeeCategory.find({ _id: { $in: catIds }, schoolId, isActive: true }).select('_id name');
  if (cats.length !== catIds.length) {
    return { error: 'All fee categories must be active and belong to this school.' };
  }
  const catMap = new Map(cats.map((c) => [c._id.toString(), c.name]));

  const cleaned = [];
  for (const item of feeItems) {
    const amount = roundMoney(item.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: 'Every fee item amount must be greater than 0.' };
    }
    cleaned.push({
      categoryId: new mongoose.Types.ObjectId(item.categoryId),
      categoryName: catMap.get(String(item.categoryId)),
      amount,
      frequency: FeeStructure.CONSTANTS.FREQUENCIES.includes(item.frequency) ? item.frequency : 'Monthly',
      dueDay: Math.min(31, Math.max(1, Number(item.dueDay) || 10)),
      description: item.description ? String(item.description).trim() : '',
    });
  }
  return { cleaned, error: null };
}

async function createStructure(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const { name, academicSessionId, classId, sectionId = null, feeItems, dueDate, lateFeeSettings, description = '' } = req.body || {};
    if (!isValidObjectId(academicSessionId) || !isValidObjectId(classId)) {
      return res.status(400).json({ success: false, message: 'Valid academicSessionId and classId are required.' });
    }
    const parsedDue = new Date(dueDate);
    if (!dueDate || Number.isNaN(parsedDue.getTime())) {
      return res.status(400).json({ success: false, message: 'A valid dueDate is required.' });
    }

    const [session, classItem] = await Promise.all([
      AcademicSession.findOne({ _id: academicSessionId, schoolId }),
      ClassModel.findOne({ _id: classId, schoolId }),
    ]);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in this school.' });
    if (!classItem) return res.status(404).json({ success: false, message: 'Class not found in this school.' });

    let validSectionId = null;
    if (sectionId) {
      if (!isValidObjectId(sectionId)) return res.status(400).json({ success: false, message: 'Invalid sectionId.' });
      const sec = await Section.findOne({ _id: sectionId, schoolId, classId: classItem._id });
      if (!sec) return res.status(400).json({ success: false, message: 'Section does not belong to selected class/school.' });
      validSectionId = sec._id;
    }

    const itemCheck = await validateFeeItems(schoolId, feeItems);
    if (itemCheck.error) return res.status(400).json({ success: false, message: itemCheck.error });

    const structure = await FeeStructure.create({
      name,
      academicSessionId: session._id,
      classId: classItem._id,
      sectionId: validSectionId,
      feeItems: itemCheck.cleaned,
      dueDate: parsedDue,
      lateFeeSettings: lateFeeSettings && typeof lateFeeSettings === 'object' ? {
        enabled: Boolean(lateFeeSettings.enabled),
        feeType: FeeStructure.CONSTANTS.LATE_FEE_TYPES.includes(lateFeeSettings.feeType) ? lateFeeSettings.feeType : 'fixed',
        value: Math.max(0, roundMoney(lateFeeSettings.value || 0)),
        perDayEnabled: Boolean(lateFeeSettings.perDayEnabled),
        perDayAmount: Math.max(0, roundMoney(lateFeeSettings.perDayAmount || 0)),
        maxLateFee: Math.max(0, roundMoney(lateFeeSettings.maxLateFee || 0)),
      } : { enabled: false },
      description,
      schoolId,
      status: 'active',
      createdBy: req.user._id,
    });

    const populated = await FeeStructure.findById(structure._id)
      .populate('academicSessionId', 'name status')
      .populate('classId', 'name')
      .populate('sectionId', 'name');

    return res.status(201).json({ success: true, message: 'Fee structure created.', feeStructure: populated });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A duplicate fee structure already exists for this configuration.');
    if (handled) return handled;
    return next(err);
  }
}

async function getStructures(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const filter = { schoolId };
    if (req.query.academicSessionId && isValidObjectId(req.query.academicSessionId)) filter.academicSessionId = req.query.academicSessionId;
    if (req.query.classId && isValidObjectId(req.query.classId)) filter.classId = req.query.classId;
    if (req.query.status && FeeStructure.CONSTANTS.STRUCTURE_STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (req.query.q && String(req.query.q).trim()) filter.name = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');

    const { page, limit, skip } = getPagination(req.query);
    const [total, feeStructures] = await Promise.all([
      FeeStructure.countDocuments(filter),
      FeeStructure.find(filter)
        .populate('academicSessionId', 'name status')
        .populate('classId', 'name')
        .populate('sectionId', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);
    return res.status(200).json({ success: true, feeStructures, pagination: paginationMeta(total, page, limit, feeStructures.length) });
  } catch (err) {
    return next(err);
  }
}

async function getStructureById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const feeStructure = await FeeStructure.findOne({ _id: req.params.id, schoolId })
      .populate('academicSessionId', 'name status')
      .populate('classId', 'name')
      .populate('sectionId', 'name');
    if (!feeStructure) return res.status(404).json({ success: false, message: 'Fee structure not found.' });
    return res.status(200).json({ success: true, feeStructure });
  } catch (err) {
    return next(err);
  }
}

async function updateStructure(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const structure = await FeeStructure.findOne({ _id: req.params.id, schoolId });
    if (!structure) return res.status(404).json({ success: false, message: 'Fee structure not found.' });

    if (req.body.name !== undefined) structure.name = req.body.name;
    if (req.body.description !== undefined) structure.description = req.body.description;
    if (req.body.dueDate !== undefined) {
      const d = new Date(req.body.dueDate);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ success: false, message: 'Invalid dueDate.' });
      structure.dueDate = d;
    }
    if (req.body.feeItems !== undefined) {
      const check = await validateFeeItems(schoolId, req.body.feeItems);
      if (check.error) return res.status(400).json({ success: false, message: check.error });
      structure.feeItems = check.cleaned;
    }
    if (req.body.lateFeeSettings && typeof req.body.lateFeeSettings === 'object') {
      structure.lateFeeSettings = {
        enabled: Boolean(req.body.lateFeeSettings.enabled),
        feeType: FeeStructure.CONSTANTS.LATE_FEE_TYPES.includes(req.body.lateFeeSettings.feeType) ? req.body.lateFeeSettings.feeType : 'fixed',
        value: Math.max(0, roundMoney(req.body.lateFeeSettings.value || 0)),
        perDayEnabled: Boolean(req.body.lateFeeSettings.perDayEnabled),
        perDayAmount: Math.max(0, roundMoney(req.body.lateFeeSettings.perDayAmount || 0)),
        maxLateFee: Math.max(0, roundMoney(req.body.lateFeeSettings.maxLateFee || 0)),
      };
    }

    // Previously issued FeeInvoices store snapshot items and are never mutated here
    await structure.save();
    return res.status(200).json({ success: true, message: 'Fee structure updated (existing invoices unchanged).', feeStructure: structure });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'Duplicate fee structure configuration.');
    if (handled) return handled;
    return next(err);
  }
}

async function updateStructureStatus(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const structure = await FeeStructure.findOne({ _id: req.params.id, schoolId });
    if (!structure) return res.status(404).json({ success: false, message: 'Fee structure not found.' });

    const nextStatus = req.body.status && FeeStructure.CONSTANTS.STRUCTURE_STATUSES.includes(req.body.status)
      ? req.body.status
      : structure.status === 'active' ? 'inactive' : 'active';
    structure.status = nextStatus;
    await structure.save();
    return res.status(200).json({ success: true, message: `Fee structure marked ${nextStatus}.`, feeStructure: structure });
  } catch (err) {
    return next(err);
  }
}

module.exports = { createStructure, getStructures, getStructureById, updateStructure, updateStructureStatus };
