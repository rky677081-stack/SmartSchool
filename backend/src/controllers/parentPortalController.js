const { streamReportCardPdf } = require('../utils/examUtils');
const {
  getLinkedChildrenForParent,
  verifyParentOwnsStudent,
  getStudentAttendanceData,
  getStudentPublishedResults,
  buildStudentReportCard,
  getStudentAssignmentsData,
  getStudentFeesData,
  getStudentTimetableData,
  getStudentLibraryData,
  getPortalNotifications,
  getUpcomingExaminationsForStudent,
} = require('../services/portalService');

async function requireLinkedChild(req, res) {
  const student = await verifyParentOwnsStudent(req.user, req.params.studentId);
  if (!student) {
    res.status(403).json({
      success: false,
      message: 'Access denied. This student is not linked to your parent account.',
    });
    return null;
  }
  return student;
}

async function getDashboard(req, res) {
  try {
    const children = await getLinkedChildrenForParent(req.user);
    const notifData = await getPortalNotifications(req.user, 6);

    const summaries = await Promise.all(
      children.map(async (child) => {
        const studentDoc = await verifyParentOwnsStudent(req.user, child.id);
        if (!studentDoc) return null;
        const [att, resData, assignData, feeData, upcomingExams] = await Promise.all([
          getStudentAttendanceData(studentDoc),
          getStudentPublishedResults(studentDoc),
          getStudentAssignmentsData(studentDoc),
          getStudentFeesData(studentDoc),
          getUpcomingExaminationsForStudent(studentDoc),
        ]);
        return {
          child,
          attendance: att.summary,
          publishedExamCount: resData.examinations.length,
          latestResult: resData.examinations[0] || null,
          upcomingExams: upcomingExams.slice(0, 3),
          pendingAssignments: assignData.pendingCount,
          fees: feeData.summary,
          upcomingFeeDue: feeData.invoices.filter((i) => i.status !== 'Cancelled' && i.balanceAmount > 0).slice(0, 2),
        };
      })
    );

    return res.status(200).json({
      success: true,
      data: {
        parent: req.user.toSafeObject ? req.user.toSafeObject() : {
          id: req.user._id,
          fullName: req.user.fullName,
          email: req.user.email,
          role: req.user.role,
        },
        childrenCount: children.length,
        childrenSummaries: summaries.filter(Boolean),
        notifications: {
          unreadCount: notifData.unreadCount,
          recent: notifData.notifications,
        },
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load parent dashboard.' });
  }
}

async function getChildren(req, res) {
  try {
    const children = await getLinkedChildrenForParent(req.user);
    return res.status(200).json({ success: true, data: children });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load linked children.' });
  }
}

async function getChildProfile(req, res) {
  try {
    const student = await requireLinkedChild(req, res);
    if (!student) return;
    const safe = student.toSafeObject();
    safe.academicSessionName = (student.academicSessionRef && student.academicSessionRef.name) || student.academicSession;
    safe.className = (student.classRef && student.classRef.name) || student.classId;
    safe.sectionName = (student.sectionRef && student.sectionRef.name) || student.sectionId;
    return res.status(200).json({ success: true, data: safe });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load child profile.' });
  }
}

async function getChildAttendance(req, res) {
  try {
    const student = await requireLinkedChild(req, res);
    if (!student) return;
    const data = await getStudentAttendanceData(student, req.query || {});
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load child attendance.' });
  }
}

async function getChildResults(req, res) {
  try {
    const student = await requireLinkedChild(req, res);
    if (!student) return;
    const data = await getStudentPublishedResults(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load child results.' });
  }
}

async function getChildReportCard(req, res) {
  try {
    const student = await requireLinkedChild(req, res);
    if (!student) return;
    const out = await buildStudentReportCard(student, req.params.examId);
    if (out.error) return res.status(out.status).json({ success: false, message: out.error });
    if (req.query.format === 'pdf') return streamReportCardPdf(res, out.report);
    return res.status(200).json({ success: true, data: out.report });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to generate report card.' });
  }
}

async function getChildAssignments(req, res) {
  try {
    const student = await requireLinkedChild(req, res);
    if (!student) return;
    const data = await getStudentAssignmentsData(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load child assignments.' });
  }
}

async function getChildFees(req, res) {
  try {
    const student = await requireLinkedChild(req, res);
    if (!student) return;
    const data = await getStudentFeesData(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load child fee information.' });
  }
}

async function getChildTimetable(req, res) {
  try {
    const student = await requireLinkedChild(req, res);
    if (!student) return;
    const data = await getStudentTimetableData(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load child timetable.' });
  }
}

async function getChildLibrary(req, res) {
  try {
    const student = await requireLinkedChild(req, res);
    if (!student) return;
    const data = await getStudentLibraryData(student);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load child library history.' });
  }
}

async function getNotifications(req, res) {
  try {
    const data = await getPortalNotifications(req.user, 50);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load parent notifications.' });
  }
}

module.exports = {
  getDashboard,
  getChildren,
  getChildProfile,
  getChildAttendance,
  getChildResults,
  getChildReportCard,
  getChildAssignments,
  getChildFees,
  getChildTimetable,
  getChildLibrary,
  getNotifications,
};
