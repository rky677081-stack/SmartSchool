/**
 * Shared Attendance Date Normalization & Percentage Policy Helpers
 *
 * Attendance Percentage Policy:
 * - Approved leave is EXCLUDED from eligible working days.
 * - Eligible Days = Present + Late + Absent
 * - Attended Days = Present + Late (late counts as attended; tracked separately)
 * - Percentage = Eligible Days === 0 ? 0 : (Attended Days / Eligible Days) * 100
 */

function normalizeDateUTC(input) {
  if (!input) return null;

  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    const [y, m, d] = input.trim().split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
    if (Number.isNaN(dt.getTime()) || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      return null;
    }
    return dt;
  }

  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0));
}

function getDateRangeForPeriod(period, referenceDateInput) {
  const ref = normalizeDateUTC(referenceDateInput) || normalizeDateUTC(new Date());
  let start = new Date(ref);
  let end = new Date(ref);

  if (period === 'weekly') {
    start = new Date(ref.getTime() - 6 * 24 * 60 * 60 * 1000);
  } else if (period === 'monthly') {
    start = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 0, 0, 0, 0, 0));
  }

  return { startDate: start, endDate: end };
}

function calculateAttendanceStats({ present = 0, absent = 0, late = 0, leave = 0 }) {
  const eligibleDays = present + absent + late;
  const attendedDays = present + late;
  const totalRecords = present + absent + late + leave;
  const attendancePercentage =
    eligibleDays === 0 ? 0 : Number(((attendedDays / eligibleDays) * 100).toFixed(1));

  return {
    present,
    absent,
    late,
    leave,
    totalRecords,
    eligibleDays,
    attendedDays,
    attendancePercentage,
    policy: 'Approved leave is excluded from eligible working days; Present and Late count as attended.',
  };
}

module.exports = {
  normalizeDateUTC,
  getDateRangeForPeriod,
  calculateAttendanceStats,
};
