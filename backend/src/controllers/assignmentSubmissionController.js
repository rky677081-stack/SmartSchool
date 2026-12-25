const fs = require('fs');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const { ROLES } = require('../constants/roles');
const { isValidObjectId } = require('../utils/schoolScope');
const {
  resolvePart10SchoolId,
  getTeacherForUser,
  getAuthorizedStudentsForUser,
} = require('../utils/part10Scope');
const { resolveSafeUploadPath } = require('../middleware/assignmentUploadMiddleware');

async function reviewSubmission(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid submission ID.' });
    }

    const submission = await AssignmentSubmission.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!submission) return res.status(404).json({ success: false, message: 'Submission not found.' });

    const assignment = await Assignment.findOne({ _id: submission.assignmentId, schoolId: scope.schoolId });
    if (!assignment) return res.status(404).json({ success: false, message: 'Parent assignment not found.' });

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(assignment.teacherId) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'You can review only submissions for your own assignments.' });
      }
    }

    const { marks, feedback } = req.body || {};
    if (marks !== undefined && marks !== null && marks !== '') {
      const numMarks = Number(marks);
      if (!Number.isFinite(numMarks) || numMarks < 0 || numMarks > assignment.maximumMarks) {
        return res.status(400).json({
          success: false,
          message: `Marks must be between 0 and ${assignment.maximumMarks}.`,
        });
      }
      submission.marks = Number(numMarks.toFixed(2));
    }

    if (feedback !== undefined) {
      submission.feedback = String(feedback).trim().slice(0, 1500);
    }

    submission.status = 'Reviewed';
    submission.reviewedBy = req.user._id;
    submission.reviewedAt = new Date();
    await submission.save();

    return res.status(200).json({
      success: true,
      message: 'Submission reviewed successfully.',
      data: submission,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to review submission.' });
  }
}

async function returnSubmission(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid submission ID.' });
    }

    const submission = await AssignmentSubmission.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!submission) return res.status(404).json({ success: false, message: 'Submission not found.' });

    const assignment = await Assignment.findOne({ _id: submission.assignmentId, schoolId: scope.schoolId });
    if (!assignment) return res.status(404).json({ success: false, message: 'Parent assignment not found.' });

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(assignment.teacherId) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'You can return only submissions for your own assignments.' });
      }
    }

    const feedback = String((req.body && req.body.feedback) || '').trim();
    if (!feedback) {
      return res.status(400).json({ success: false, message: 'Feedback explaining what to correct is required.' });
    }

    submission.status = 'Returned for Correction';
    submission.feedback = feedback.slice(0, 1500);
    submission.reviewedBy = req.user._id;
    submission.reviewedAt = new Date();
    await submission.save();

    return res.status(200).json({
      success: true,
      message: 'Submission returned for correction.',
      data: submission,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to return submission.' });
  }
}

async function downloadSubmissionFile(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid submission ID.' });
    }

    const submission = await AssignmentSubmission.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!submission) return res.status(404).json({ success: false, message: 'Submission not found.' });

    const assignment = await Assignment.findOne({ _id: submission.assignmentId, schoolId: scope.schoolId });
    if (!assignment) return res.status(404).json({ success: false, message: 'Parent assignment not found.' });

    if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(assignment.teacherId) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to this submission file.' });
      }
    } else if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const authorized = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      if (!authorized.some((s) => String(s._id) === String(submission.studentId))) {
        return res.status(403).json({ success: false, message: 'Access denied to this submission file.' });
      }
    }

    const meta = (submission.attachments || []).find((a) => a.storedName === req.params.storedName);
    if (!meta) return res.status(404).json({ success: false, message: 'Submission attachment not found.' });

    const safePath = resolveSafeUploadPath('submissions', meta.storedName);
    if (!safePath || !fs.existsSync(safePath)) {
      return res.status(404).json({ success: false, message: 'Attachment file is missing on server.' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(safePath, meta.originalName);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to download submission file.' });
  }
}

module.exports = {
  reviewSubmission,
  returnSubmission,
  downloadSubmissionFile,
};
