const { streamReportCardPdf } = require('../utils/examUtils');
const {
  resolveAuthenticatedStudent,
  getStudentAttendanceData,
  getStudentPublishedResults,
  buildStudentReportCard,
  getStudentAssignmentsData,
  getStudentFeesData,
  getStudentTimetableData,
  getStudentLibraryData,
  getPortalNotifications,
  getStudentDashboardBundle,
} = require('../services/portalService');

async function requireOwnStudent(req, res) {
  const student = await resolveAuthenticatedStudent(req.user);
  if (!student) {
    res.status(404).json({
      success: false,
      message: 'No active student profile is linked to your account. Contact your school administrator.',
    });
    return null;
  }
  return student;
}

async function getDashboard(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const bundle = await getStudentDashboardBundle(student, req.user);
    return res.status(200).json({ success: true, data: bundle });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load student dashboard.' });
  }
}

async function getProfile(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const safe = student.toSafeObject();
    safe.academicSessionName = (student.academicSessionRef && student.academicSessionRef.name) || student.academicSession;
    safe.className = (student.classRef && student.classRef.name) || student.classId;
    safe.sectionName = (student.sectionRef && student.sectionRef.name) || student.sectionId;
    return res.status(200).json({ success: true, data: safe });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load student profile.' });
  }
}

async function getAttendance(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const data = await getStudentAttendanceData(student, req.query || {});
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load attendance.' });
  }
}

async function getResults(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const data = await getStudentPublishedResults(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load examination results.' });
  }
}

async function getReportCard(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const out = await buildStudentReportCard(student, req.params.examId);
    if (out.error) return res.status(out.status).json({ success: false, message: out.error });
    if (req.query.format === 'pdf') {
      return streamReportCardPdf(res, out.report);
    }
    return res.status(200).json({ success: true, data: out.report });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to generate report card.' });
  }
}

async function getAssignments(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const data = await getStudentAssignmentsData(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load assignments.' });
  }
}

async function getFees(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const data = await getStudentFeesData(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load fee information.' });
  }
}

async function getTimetable(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const data = await getStudentTimetableData(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load timetable.' });
  }
}

async function getLibrary(req, res) {
  try {
    const student = await requireOwnStudent(req, res);
    if (!student) return;
    const data = await getStudentLibraryData(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load library history.' });
  }
}

async function getNotifications(req, res) {
  try {
    const data = await getPortalNotifications(req.user, 50);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load notifications.' });
  }
}

module.exports = {
  getDashboard,
  getProfile,
  getAttendance,
  getResults,
  getReportCard,
  getAssignments,
  getFees,
  getTimetable,
  getLibrary,
  getNotifications,
};
