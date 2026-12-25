const FeeCategory = require('../models/FeeCategory');
const { isValidObjectId, escapeRegex, getPagination, paginationMeta, handleMongooseError } = require('../utils/schoolScope');
const { resolveFeeSchoolId } = require('../utils/feeScope');

async function createCategory(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const category = await FeeCategory.create({
      name: req.body && req.body.name,
      description: (req.body && req.body.description) || '',
      schoolId,
      isActive: true,
      createdBy: req.user._id,
    });
    return res.status(201).json({ success: true, message: 'Fee category created.', category });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A fee category with this name already exists.');
    if (handled) return handled;
    return next(err);
  }
}

async function getCategories(req, res, next) {
  try {
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const filter = { schoolId };
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;
    if (req.query.q && String(req.query.q).trim()) {
      filter.name = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, categories] = await Promise.all([
      FeeCategory.countDocuments(filter),
      FeeCategory.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
    ]);
    return res.status(200).json({ success: true, categories, pagination: paginationMeta(total, page, limit, categories.length) });
  } catch (err) {
    return next(err);
  }
}

async function getCategoryById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid category ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const category = await FeeCategory.findOne({ _id: req.params.id, schoolId });
    if (!category) return res.status(404).json({ success: false, message: 'Fee category not found.' });
    return res.status(200).json({ success: true, category });
  } catch (err) {
    return next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid category ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const category = await FeeCategory.findOne({ _id: req.params.id, schoolId });
    if (!category) return res.status(404).json({ success: false, message: 'Fee category not found.' });

    if (req.body.name !== undefined) category.name = req.body.name;
    if (req.body.description !== undefined) category.description = req.body.description;
    await category.save();
    return res.status(200).json({ success: true, message: 'Fee category updated.', category });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A fee category with this name already exists.');
    if (handled) return handled;
    return next(err);
  }
}

async function updateCategoryStatus(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid category ID.' });
    const { schoolId, status, error } = resolveFeeSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const category = await FeeCategory.findOne({ _id: req.params.id, schoolId });
    if (!category) return res.status(404).json({ success: false, message: 'Fee category not found.' });

    category.isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : !category.isActive;
    await category.save();
    return res.status(200).json({
      success: true,
      message: `Category ${category.isActive ? 'activated' : 'deactivated'}.`,
      category,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { createCategory, getCategories, getCategoryById, updateCategory, updateCategoryStatus };
