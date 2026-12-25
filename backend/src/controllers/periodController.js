const Period = require('../models/Period');
const Timetable = require('../models/Timetable');
const { timeToMinutes, isValidTimeRange } = require('../utils/examUtils');
const {
  isValidObjectId,
  handleMongooseError,
} = require('../utils/schoolScope');
const {
  DAYS_OF_WEEK,
  DEFAULT_WORKING_DAYS,
  resolvePart10SchoolId,
  normalizeDayOfWeek,
} = require('../utils/part10Scope');

function timesOverlap(startA, endA, startB, endB) {
  const sA = timeToMinutes(startA);
  const eA = timeToMinutes(endA);
  const sB = timeToMinutes(startB);
  const eB = timeToMinutes(endB);
  if ([sA, eA, sB, eB].some((v) => v === null)) return false;
  return sA < eB && sB < eA;
}

function sanitizeWorkingDays(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [...DEFAULT_WORKING_DAYS];
  const unique = [];
  raw.forEach((d) => {
    const norm = normalizeDayOfWeek(d);
    if (norm && !unique.includes(norm)) unique.push(norm);
  });
  return unique.length > 0 ? unique : null;
}

async function listPeriods(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = { schoolId: scope.schoolId };
    if (req.query.status && ['active', 'inactive'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const periods = await Period.find(filter).sort({ periodNumber: 1, startTime: 1 });
    return res.status(200).json({
      success: true,
      data: periods,
      meta: { daysOfWeek: DAYS_OF_WEEK, total: periods.length },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to fetch periods.' });
  }
}

async function createPeriod(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const { name, periodNumber, startTime, endTime, isBreak, workingDays, status } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Period name is required.' });
    }
    const num = Number(periodNumber);
    if (!Number.isInteger(num) || num < 1 || num > 20) {
      return res.status(400).json({ success: false, message: 'periodNumber must be an integer between 1 and 20.' });
    }
    if (!isValidTimeRange(String(startTime || '').trim(), String(endTime || '').trim())) {
      return res.status(400).json({ success: false, message: 'Valid HH:MM startTime and endTime (end > start) are required.' });
    }

    const validDays = sanitizeWorkingDays(workingDays);
    if (!validDays) {
      return res.status(400).json({ success: false, message: 'workingDays must contain valid day names.' });
    }

    const existingPeriods = await Period.find({ schoolId: scope.schoolId, status: 'active' });
    const overlap = existingPeriods.find((p) => timesOverlap(startTime, endTime, p.startTime, p.endTime));
    if (overlap) {
      return res.status(409).json({
        success: false,
        message: `Time range overlaps with existing period "${overlap.name}" (${overlap.startTime}-${overlap.endTime}).`,
      });
    }

    const period = await Period.create({
      name: String(name).trim(),
      periodNumber: num,
      startTime: String(startTime).trim(),
      endTime: String(endTime).trim(),
      isBreak: Boolean(isBreak),
      workingDays: validDays,
      status: status === 'inactive' ? 'inactive' : 'active',
      schoolId: scope.schoolId,
    });

    return res.status(201).json({
      success: true,
      message: 'Period created successfully.',
      data: period,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A period with this period number already exists in the school.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to create period.' });
  }
}

async function updatePeriod(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid period ID.' });
    }

    const period = await Period.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!period) {
      return res.status(404).json({ success: false, message: 'Period not found.' });
    }

    const { name, periodNumber, startTime, endTime, isBreak, workingDays, status } = req.body || {};
    const nextStart = startTime !== undefined ? String(startTime).trim() : period.startTime;
    const nextEnd = endTime !== undefined ? String(endTime).trim() : period.endTime;

    if (!isValidTimeRange(nextStart, nextEnd)) {
      return res.status(400).json({ success: false, message: 'Valid HH:MM startTime and endTime (end > start) are required.' });
    }

    const nextStatus = status !== undefined ? (status === 'inactive' ? 'inactive' : 'active') : period.status;
    if (nextStatus === 'active') {
      const others = await Period.find({
        schoolId: scope.schoolId,
        status: 'active',
        _id: { $ne: period._id },
      });
      const overlap = others.find((p) => timesOverlap(nextStart, nextEnd, p.startTime, p.endTime));
      if (overlap) {
        return res.status(409).json({
          success: false,
          message: `Time range overlaps with existing period "${overlap.name}" (${overlap.startTime}-${overlap.endTime}).`,
        });
      }
    }

    if (name !== undefined) period.name = String(name).trim();
    if (periodNumber !== undefined) period.periodNumber = Number(periodNumber);
    period.startTime = nextStart;
    period.endTime = nextEnd;
    if (isBreak !== undefined) period.isBreak = Boolean(isBreak);
    if (workingDays !== undefined) {
      const validDays = sanitizeWorkingDays(workingDays);
      if (!validDays) {
        return res.status(400).json({ success: false, message: 'workingDays must contain valid day names.' });
      }
      period.workingDays = validDays;
    }
    period.status = nextStatus;

    await period.save();

    return res.status(200).json({
      success: true,
      message: 'Period updated successfully.',
      data: period,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A period with this period number already exists in the school.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to update period.' });
  }
}

async function deletePeriod(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid period ID.' });
    }

    const period = await Period.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!period) {
      return res.status(404).json({ success: false, message: 'Period not found.' });
    }

    const usedCount = await Timetable.countDocuments({ schoolId: scope.schoolId, periodId: period._id });
    if (usedCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete period because it is referenced by ${usedCount} timetable entries. Deactivate it instead.`,
      });
    }

    await period.deleteOne();
    return res.status(200).json({ success: true, message: 'Period deleted successfully.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to delete period.' });
  }
}

module.exports = {
  timesOverlap,
  listPeriods,
  createPeriod,
  updatePeriod,
  deletePeriod,
};
