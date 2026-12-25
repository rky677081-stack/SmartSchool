const mongoose = require('mongoose');
const AcademicSession = require('../models/AcademicSession');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
} = require('../utils/schoolScope');

async function hasOverlappingActiveSession({ schoolId, startDate, endDate, excludeId = null }) {
  const query = {
    schoolId,
    status: 'active',
    startDate: { $lte: endDate },
    endDate: { $gte: startDate },
  };
  if (excludeId) query._id = { $ne: excludeId };
  const conflict = await AcademicSession.findOne(query).select('name');
  return conflict;
}

async function createSession(req, res, next) {
  try {
    const { schoolId, error, status } = resolveWriteSchoolId(req);
    if (error) return res.status(status).json({ success: false, message: error });

    const name = req.body && req.body.name ? String(req.body.name).trim() : '';
    const startDate = req.body && req.body.startDate ? new Date(req.body.startDate) : null;
    const endDate = req.body && req.body.endDate ? new Date(req.body.endDate) : null;
    const reqStatus = req.body && req.body.status ? String(req.body.status).trim() : 'upcoming';

    if (!name || !startDate || !endDate || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return res.status(400).json({
        success: false,
        message: 'Name, valid startDate, and valid endDate are required.',
      });
    }

    if (endDate <= startDate) {
      return res.status(400).json({
        success: false,
        message: 'End date must be after start date.',
      });
    }

    if (reqStatus === 'active') {
      const conflict = await hasOverlappingActiveSession({ schoolId, startDate, endDate });
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: `Date range overlaps with active session "${conflict.name}".`,
        });
      }
    }

    const session = await AcademicSession.create({
      name,
      startDate,
      endDate,
      schoolId,
      status: reqStatus,
      isCurrent: false, // Activation endpoint explicitly sets isCurrent
    });

    return res.status(201).json({
      success: true,
      message: 'Academic session created successfully.',
      session,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'An academic session with this name already exists for this school.');
    if (handled) return handled;
    return next(err);
  }
}

async function getSessions(req, res, next) {
  try {
    const { filter, error, status: scopeStatus } = buildSchoolFilter(req);
    if (error) return res.status(scopeStatus || 403).json({ success: false, message: error });

    if (req.query.status && AcademicSession.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.q && String(req.query.q).trim()) {
      filter.name = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    }

    const { page, limit, skip } = getPagination(req.query);
    const [total, sessions] = await Promise.all([
      AcademicSession.countDocuments(filter),
      AcademicSession.find(filter).sort({ isCurrent: -1, startDate: -1 }).skip(skip).limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      sessions,
      pagination: paginationMeta(total, page, limit, sessions.length),
    });
  } catch (err) {
    return next(err);
  }
}

async function getSessionById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const session = await AcademicSession.findOne(filter);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found.' });

    return res.status(200).json({ success: true, session });
  } catch (err) {
    return next(err);
  }
}

async function updateSession(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const session = await AcademicSession.findOne(filter);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found.' });

    if (req.body.name !== undefined) session.name = String(req.body.name).trim();
    if (req.body.startDate !== undefined) session.startDate = new Date(req.body.startDate);
    if (req.body.endDate !== undefined) session.endDate = new Date(req.body.endDate);

    if (session.endDate <= session.startDate) {
      return res.status(400).json({ success: false, message: 'End date must be after start date.' });
    }

    if (session.status === 'active') {
      const conflict = await hasOverlappingActiveSession({
        schoolId: session.schoolId,
        startDate: session.startDate,
        endDate: session.endDate,
        excludeId: session._id,
      });
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: `Date range overlaps with active session "${conflict.name}".`,
        });
      }
    }

    await session.save();
    return res.status(200).json({
      success: true,
      message: 'Academic session updated successfully.',
      session,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'An academic session with this name already exists for this school.');
    if (handled) return handled;
    return next(err);
  }
}

async function activateSession(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const session = await AcademicSession.findOne(filter);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found.' });

    if (session.status === 'completed') {
      return res.status(400).json({ success: false, message: 'Completed sessions cannot be re-activated.' });
    }

    const conflict = await hasOverlappingActiveSession({
      schoolId: session.schoolId,
      startDate: session.startDate,
      endDate: session.endDate,
      excludeId: session._id,
    });
    if (conflict) {
      return res.status(409).json({
        success: false,
        message: `Cannot activate: date range overlaps with active session "${conflict.name}". Close it first.`,
      });
    }

    // Clear previous current session for this school before marking the new one current
    await AcademicSession.updateMany(
      { schoolId: session.schoolId, isCurrent: true, _id: { $ne: session._id } },
      { $set: { isCurrent: false } }
    );

    session.status = 'active';
    session.isCurrent = true;
    await session.save();

    return res.status(200).json({
      success: true,
      message: `Academic session "${session.name}" is now active and current.`,
      session,
    });
  } catch (err) {
    return next(err);
  }
}

async function closeSession(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
    }
    const { filter, error } = buildSchoolFilter(req, { _id: new mongoose.Types.ObjectId(req.params.id) });
    if (error) return res.status(403).json({ success: false, message: error });

    const session = await AcademicSession.findOne(filter);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found.' });

    session.status = 'completed';
    session.isCurrent = false;
    await session.save();

    return res.status(200).json({
      success: true,
      message: `Academic session "${session.name}" has been closed.`,
      session,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createSession,
  getSessions,
  getSessionById,
  updateSession,
  activateSession,
  closeSession,
};
