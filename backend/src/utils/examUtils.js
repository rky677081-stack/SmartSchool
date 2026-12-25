const PDFDocument = require('pdfkit');

const DEFAULT_GRADE_SCALE = Object.freeze([
  { gradeName: 'A+', minimumPercentage: 90, maximumPercentage: 100, remarks: 'Outstanding' },
  { gradeName: 'A', minimumPercentage: 80, maximumPercentage: 89.99, remarks: 'Excellent' },
  { gradeName: 'B', minimumPercentage: 70, maximumPercentage: 79.99, remarks: 'Very Good' },
  { gradeName: 'C', minimumPercentage: 60, maximumPercentage: 69.99, remarks: 'Good' },
  { gradeName: 'D', minimumPercentage: 40, maximumPercentage: 59.99, remarks: 'Satisfactory' },
  { gradeName: 'F', minimumPercentage: 0, maximumPercentage: 39.99, remarks: 'Needs Improvement' },
]);

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

function timeToMinutes(t) {
  if (typeof t !== 'string' || !TIME_REGEX.test(t.trim())) return null;
  const [h, m] = t.trim().split(':').map(Number);
  return h * 60 + m;
}

function isValidTimeRange(startTime, endTime) {
  const s = timeToMinutes(startTime);
  const e = timeToMinutes(endTime);
  return s !== null && e !== null && e > s;
}

function rangesOverlap(minA, maxA, minB, maxB) {
  return minA <= maxB && minB <= maxA;
}

function resolveGrade(percentage, gradeScales) {
  const scales = Array.isArray(gradeScales) && gradeScales.length ? gradeScales : DEFAULT_GRADE_SCALE;
  const pct = Number(percentage);

  const matched = scales.find((g) => pct >= Number(g.minimumPercentage) && pct <= Number(g.maximumPercentage));
  if (matched) {
    return { grade: matched.gradeName, gradeRemarks: matched.remarks || '' };
  }

  // Fallback by closest upper bound if percentage has fractional edge between integer bands
  const sorted = [...scales].sort((a, b) => Number(b.minimumPercentage) - Number(a.minimumPercentage));
  const floorMatch = sorted.find((g) => pct >= Number(g.minimumPercentage));
  if (floorMatch) {
    return { grade: floorMatch.gradeName, gradeRemarks: floorMatch.remarks || '' };
  }

  return { grade: 'F', gradeRemarks: 'Needs Improvement' };
}

/**
 * Authoritative server-side marks, percentage, grade, and pass/fail calculation.
 * Never trusts pre-calculated fields from the frontend.
 */
function computeResultServerSide({
  theoryMarks = 0,
  practicalMarks = 0,
  internalMarks = 0,
  isAbsent = false,
  maximumMarks,
  passingMarks,
  gradeScales = [],
}) {
  if (isAbsent) {
    return {
      theoryMarks: 0,
      practicalMarks: 0,
      internalMarks: 0,
      totalMarks: 0,
      percentage: 0,
      grade: 'AB',
      resultStatus: 'absent',
      gradeRemarks: 'Absent',
    };
  }

  const theory = Number(theoryMarks) || 0;
  const practical = Number(practicalMarks) || 0;
  const internal = Number(internalMarks) || 0;

  if (theory < 0 || practical < 0 || internal < 0) {
    throw new Error('Marks cannot be negative.');
  }

  const totalMarks = Number((theory + practical + internal).toFixed(2));
  if (totalMarks > Number(maximumMarks)) {
    throw new Error(`Total marks (${totalMarks}) cannot exceed maximum marks (${maximumMarks}).`);
  }

  const percentage = Number(((totalMarks / Number(maximumMarks)) * 100).toFixed(2));
  const resultStatus = totalMarks >= Number(passingMarks) ? 'pass' : 'fail';
  const { grade, gradeRemarks } = resolveGrade(percentage, gradeScales);

  return {
    theoryMarks: theory,
    practicalMarks: practical,
    internalMarks: internal,
    totalMarks,
    percentage,
    grade,
    resultStatus,
    gradeRemarks,
  };
}

/**
 * Streams a polished PDF report card directly to the HTTP response via PDFKit.
 */
function streamReportCardPdf(res, report) {
  const safeName = String(report.student.admissionNumber || 'student').replace(/[^\w-]/g, '_');
  const doc = new PDFDocument({ margin: 46, size: 'A4' });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="SmartSchool_ReportCard_${safeName}.pdf"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  doc.pipe(res);

  // Header Banner
  doc.rect(0, 0, doc.page.width, 96).fill('#0f172a');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('SmartSchool Management System', 46, 28);
  doc.fillColor('#93c5fd').font('Helvetica').fontSize(11).text('Official Student Academic Report Card', 46, 54);
  doc.fillColor('#e2e8f0').fontSize(10).text(report.examination.name, 46, 70);

  doc.moveDown(3);
  let y = 118;

  // Student Metadata Box
  doc.roundedRect(46, y, doc.page.width - 92, 82, 8).strokeColor('#cbd5e1').lineWidth(1).stroke();
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10);
  doc.text(`Student Name:`, 60, y + 14);
  doc.text(`Admission No:`, 320, y + 14);
  doc.text(`Class / Section:`, 60, y + 36);
  doc.text(`Academic Session:`, 320, y + 36);
  doc.text(`Examination:`, 60, y + 58);
  doc.text(`Result Status:`, 320, y + 58);

  doc.font('Helvetica').fillColor('#334155');
  doc.text(report.student.fullName, 148, y + 14);
  doc.text(report.student.admissionNumber, 405, y + 14);
  doc.text(`${report.student.className} - ${report.student.sectionName}`, 148, y + 36);
  doc.text(report.examination.sessionName || '—', 420, y + 36);
  doc.text(`${report.examination.name} (${report.examination.examType})`, 148, y + 58);
  doc.font('Helvetica-Bold').fillColor(report.summary.overallStatus === 'PASS' ? '#059669' : '#dc2626')
    .text(report.summary.overallStatus, 405, y + 58);

  y += 104;

  // Table Header
  const colX = [46, 200, 260, 320, 380, 440, 500];
  doc.rect(46, y, doc.page.width - 92, 24).fill('#2563eb');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9);
  doc.text('Subject', colX[0] + 6, y + 8);
  doc.text('Theory', colX[1], y + 8);
  doc.text('Pract.', colX[2], y + 8);
  doc.text('Intern.', colX[3], y + 8);
  doc.text('Obt/Max', colX[4], y + 8);
  doc.text('Grade', colX[5], y + 8);
  doc.text('Status', colX[6], y + 8);
  y += 24;

  // Rows
  doc.font('Helvetica').fontSize(9.5);
  report.subjects.forEach((subj, i) => {
    if (y > 700) {
      doc.addPage();
      y = 50;
    }
    if (i % 2 === 0) {
      doc.rect(46, y, doc.page.width - 92, 22).fill('#f8fafc');
    }
    doc.fillColor('#0f172a');
    doc.text(`${subj.subjectName} (${subj.subjectCode})`, colX[0] + 6, y + 6, { width: 148 });
    doc.text(subj.resultStatus === 'absent' ? 'AB' : String(subj.theoryMarks), colX[1], y + 6);
    doc.text(subj.resultStatus === 'absent' ? '—' : String(subj.practicalMarks), colX[2], y + 6);
    doc.text(subj.resultStatus === 'absent' ? '—' : String(subj.internalMarks), colX[3], y + 6);
    doc.text(`${subj.totalMarks} / ${subj.maximumMarks}`, colX[4], y + 6);
    doc.text(subj.grade, colX[5], y + 6);
    doc.fillColor(subj.resultStatus === 'pass' ? '#059669' : '#dc2626').text(subj.resultStatus.toUpperCase(), colX[6], y + 6);
    y += 22;
  });

  // Summary Box
  y += 16;
  doc.roundedRect(46, y, doc.page.width - 92, 54, 6).fill('#eff6ff');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10.5);
  doc.text(`Total Marks: ${report.summary.totalObtained} / ${report.summary.totalMaximum}`, 62, y + 12);
  doc.text(`Overall Percentage: ${report.summary.overallPercentage}%`, 250, y + 12);
  doc.text(`Overall Grade: ${report.summary.overallGrade}`, 435, y + 12);
  doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
  doc.text(`Teacher Remarks: ${report.summary.teacherRemarks || 'Good effort. Keep working steadily.'}`, 62, y + 32);

  // Signatures
  y += 110;
  doc.strokeColor('#64748b').lineWidth(0.8);
  doc.moveTo(60, y).lineTo(190, y).stroke();
  doc.moveTo(235, y).lineTo(365, y).stroke();
  doc.moveTo(410, y).lineTo(540, y).stroke();
  doc.fillColor('#475569').fontSize(9);
  doc.text('Class Teacher', 92, y + 6);
  doc.text('Principal', 278, y + 6);
  doc.text('Parent / Guardian', 438, y + 6);

  // Footer
  doc.fontSize(8).fillColor('#94a3b8').text(
    `Generated electronically by SmartSchool • Published: ${report.examination.publishedAt ? new Date(report.examination.publishedAt).toDateString() : 'Draft Preview'}`,
    46,
    doc.page.height - 46,
    { align: 'center', width: doc.page.width - 92 }
  );

  doc.end();
}

module.exports = {
  DEFAULT_GRADE_SCALE,
  timeToMinutes,
  isValidTimeRange,
  rangesOverlap,
  resolveGrade,
  computeResultServerSide,
  streamReportCardPdf,
};
