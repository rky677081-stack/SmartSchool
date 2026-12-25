/**
 * Seed 15 demo teachers, 7 days of demo student attendance, and demo fee categories,
 * structures, assignments, invoices, and payments (in INR) for demo/testing.
 * Safe to run multiple times (idempotent).
 *
 * Usage:
 *   npm run seed:demo-all
 *   node scripts/seedDemoData.js [7-CHAR-SCHOOL-ID]
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const connectDatabase = require('../src/config/database');
const School = require('../src/models/School');
const User = require('../src/models/User');
const Student = require('../src/models/Student');
const Teacher = require('../src/models/Teacher');
const AcademicSession = require('../src/models/AcademicSession');
const ClassModel = require('../src/models/Class');
const Section = require('../src/models/Section');
const StudentAttendance = require('../src/models/StudentAttendance');
const FeeCategory = require('../src/models/FeeCategory');
const FeeStructure = require('../src/models/FeeStructure');
const StudentFeeAssignment = require('../src/models/StudentFeeAssignment');
const FeeInvoice = require('../src/models/FeeInvoice');
const FeePayment = require('../src/models/FeePayment');
const { normalizeSchoolId, isValidSchoolId } = require('../src/utils/validators');

const TEACHER_PROFILES = [
  { firstName: 'Dr. Ramesh', lastName: 'Kulkarni', gender: 'Male', designation: 'Principal', department: 'Administration', qualification: 'Ph.D., M.Ed.', specialization: 'Educational Leadership', exp: 18, salary: 95000, subject: 'Administration' },
  { firstName: 'Sunita', lastName: 'Deshmukh', gender: 'Female', designation: 'Vice Principal', department: 'Administration', qualification: 'M.A., M.Ed.', specialization: 'Curriculum Planning', exp: 14, salary: 78000, subject: 'English' },
  { firstName: 'Amit', lastName: 'Sharma', gender: 'Male', designation: 'Class Teacher', department: 'Mathematics', qualification: 'M.Sc., B.Ed.', specialization: 'Applied Mathematics', exp: 9, salary: 52000, subject: 'Mathematics' },
  { firstName: 'Priya', lastName: 'Nair', gender: 'Female', designation: 'Class Teacher', department: 'Science', qualification: 'M.Sc., B.Ed.', specialization: 'Physics', exp: 8, salary: 50000, subject: 'Physics' },
  { firstName: 'Rajesh', lastName: 'Verma', gender: 'Male', designation: 'Subject Teacher', department: 'Science', qualification: 'M.Sc., B.Ed.', specialization: 'Chemistry', exp: 11, salary: 54000, subject: 'Chemistry' },
  { firstName: 'Kavita', lastName: 'Joshi', gender: 'Female', designation: 'Class Teacher', department: 'English', qualification: 'M.A., B.Ed.', specialization: 'English Literature', exp: 7, salary: 46000, subject: 'English' },
  { firstName: 'Suresh', lastName: 'Patel', gender: 'Male', designation: 'Subject Teacher', department: 'Computer Science', qualification: 'M.Tech., B.Ed.', specialization: 'Computer Applications', exp: 6, salary: 55000, subject: 'Computer Science' },
  { firstName: 'Meenakshi', lastName: 'Iyer', gender: 'Female', designation: 'Class Teacher', department: 'Social Studies', qualification: 'M.A., B.Ed.', specialization: 'History & Civics', exp: 10, salary: 48000, subject: 'Social Studies' },
  { firstName: 'Vikram', lastName: 'Rathore', gender: 'Male', designation: 'Subject Teacher', department: 'Mathematics', qualification: 'M.Sc., B.Ed.', specialization: 'Algebra & Geometry', exp: 5, salary: 44000, subject: 'Mathematics' },
  { firstName: 'Anjali', lastName: 'Gupta', gender: 'Female', designation: 'Subject Teacher', department: 'Hindi', qualification: 'M.A., B.Ed.', specialization: 'Hindi Sahitya', exp: 8, salary: 45000, subject: 'Hindi' },
  { firstName: 'Deepak', lastName: 'Mishra', gender: 'Male', designation: 'Class Teacher', department: 'Science', qualification: 'M.Sc., B.Ed.', specialization: 'Biology', exp: 6, salary: 47000, subject: 'Biology' },
  { firstName: 'Neha', lastName: 'Kapoor', gender: 'Female', designation: 'Subject Teacher', department: 'Commerce', qualification: 'M.Com., B.Ed.', specialization: 'Accountancy', exp: 7, salary: 49000, subject: 'Accountancy' },
  { firstName: 'Manoj', lastName: 'Tiwari', gender: 'Male', designation: 'Librarian', department: 'Library', qualification: 'M.Lib.Sc.', specialization: 'Digital Library', exp: 9, salary: 38000, subject: 'Library' },
  { firstName: 'Pooja', lastName: 'Bansal', gender: 'Female', designation: 'Accountant', department: 'Accounts', qualification: 'M.Com., CA Inter', specialization: 'School Finance', exp: 6, salary: 42000, subject: 'Accounts' },
  { firstName: 'Arvind', lastName: 'Chauhan', gender: 'Male', designation: 'Subject Teacher', department: 'Physical Education', qualification: 'M.P.Ed.', specialization: 'Athletics & Yoga', exp: 5, salary: 40000, subject: 'Physical Education' },
];

const PAYMENT_METHODS = ['UPI', 'Cash', 'Bank Transfer', 'Card'];

function startOfUtcDay(date) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

async function resolveTargetSchoolId() {
  const argCode = normalizeSchoolId(process.argv[2] || process.env.DEMO_SCHOOL_ID || '');
  if (argCode) {
    if (!isValidSchoolId(argCode)) {
      throw new Error('Provided schoolId must be a 7-character code (A-Z and 0-9).');
    }
    return argCode;
  }

  const school = await School.findOne({}).sort({ createdAt: 1 }).lean();
  if (school && isValidSchoolId(school.schoolId)) return normalizeSchoolId(school.schoolId);

  const student = await Student.findOne({ isDeleted: false }).sort({ createdAt: 1 }).lean();
  if (student && isValidSchoolId(student.schoolId)) return normalizeSchoolId(student.schoolId);

  const scopedUser = await User.findOne({ schoolId: { $ne: null } }).sort({ createdAt: 1 }).lean();
  if (scopedUser && isValidSchoolId(scopedUser.schoolId)) return normalizeSchoolId(scopedUser.schoolId);

  throw new Error('No existing school found. Run npm run seed:demo-students first or pass a 7-char schoolId.');
}

async function resolveActorUserId(schoolId) {
  const admin =
    (await User.findOne({ schoolId, role: 'SCHOOL_ADMIN' }).lean()) ||
    (await User.findOne({ role: 'SUPER_ADMIN' }).lean()) ||
    (await User.findOne({}).lean());
  if (!admin) {
    throw new Error('No User found in database. Run npm run setup:super-admin first.');
  }
  return admin._id;
}

async function ensureAcademicStructure(schoolId) {
  let session = await AcademicSession.findOne({ schoolId, isCurrent: true });
  if (!session) {
    session = await AcademicSession.findOne({ schoolId, name: '2026-2027' });
  }
  if (!session) {
    session = await AcademicSession.create({
      name: '2026-2027',
      startDate: new Date('2026-04-01T00:00:00.000Z'),
      endDate: new Date('2027-03-31T00:00:00.000Z'),
      schoolId,
      status: 'active',
      isCurrent: true,
    });
  }

  const classMap = new Map();
  const sectionMap = new Map();

  for (let level = 1; level <= 12; level += 1) {
    const className = `Class ${level}`;
    let cls = await ClassModel.findOne({ schoolId, academicSessionId: session._id, name: className });
    if (!cls) {
      cls = await ClassModel.create({
        name: className,
        numericLevel: level,
        description: `${className} academic curriculum`,
        schoolId,
        academicSessionId: session._id,
        capacity: 45,
        status: 'active',
      });
    }
    classMap.set(className, cls);

    for (const secName of ['A', 'B', 'C']) {
      let sec = await Section.findOne({ schoolId, classId: cls._id, name: secName });
      if (!sec) {
        sec = await Section.create({
          name: secName,
          classId: cls._id,
          academicSessionId: session._id,
          schoolId,
          capacity: 40,
          status: 'active',
        });
      }
      sectionMap.set(`${className}:${secName}`, sec);
    }
  }

  return { session, classMap, sectionMap };
}

async function seedTeachers(schoolId) {
  const candidates = TEACHER_PROFILES.map((t, idx) => {
    const num = idx + 1;
    const employeeId = `DEMO-EMP-${String(num).padStart(3, '0')}`;
    const assignedClassNum = ((idx % 12) + 1);
    const assignedClassName = `Class ${assignedClassNum}`;
    const sectionId = ['A', 'B', 'C'][idx % 3];

    return {
      employeeId,
      firstName: t.firstName,
      middleName: '',
      lastName: t.lastName,
      email: `teacher.${num}.${schoolId.toLowerCase()}@smartschool.demo`,
      phone: `+91 99${String(30000000 + num * 12345).slice(0, 8)}`,
      gender: t.gender,
      dateOfBirth: new Date(`${1980 + (idx % 15)}-06-${String((idx % 20) + 5).padStart(2, '0')}T00:00:00.000Z`),
      address: `${20 + num} Teachers Colony`,
      city: 'Jaipur',
      state: 'Rajasthan',
      postalCode: '302001',
      qualification: t.qualification,
      specialization: t.specialization,
      experienceYears: t.exp,
      joiningDate: new Date(`${2018 + (idx % 7)}-04-01T00:00:00.000Z`),
      employmentType: 'Full-Time',
      designation: t.designation,
      department: t.department,
      salary: { amount: t.salary, currency: 'INR', payFrequency: 'Monthly' },
      assignedClasses: [
        {
          classId: assignedClassName,
          sectionId,
          isClassTeacher: t.designation === 'Class Teacher',
          academicSession: '2026-2027',
        },
      ],
      assignedSubjects: [
        {
          subjectName: t.subject,
          classId: assignedClassName,
          sectionId,
        },
      ],
      schoolId,
      status: num === 15 ? 'On Leave' : 'Active',
    };
  });

  const existing = await Teacher.find(
    { schoolId, employeeId: { $in: candidates.map((c) => c.employeeId) } },
    { employeeId: 1 }
  ).lean();
  const existingSet = new Set(existing.map((e) => e.employeeId));
  const toInsert = candidates.filter((c) => !existingSet.has(c.employeeId));

  let inserted = 0;
  if (toInsert.length > 0) {
    const docs = await Teacher.insertMany(toInsert, { ordered: false });
    inserted = docs.length;
  }
  const totalTeachers = await Teacher.countDocuments({ schoolId, isDeleted: { $ne: true } });
  return { inserted, skipped: existingSet.size, totalTeachers };
}

async function seedAttendance(schoolId, actorUserId, session, classMap, sectionMap) {
  const students = await Student.find({ schoolId, isDeleted: false, status: 'Active' }).lean();
  if (!students.length) {
    return { inserted: 0, totalAttendance: 0 };
  }

  const today = startOfUtcDay(new Date());
  const docs = [];

  for (let dayOffset = 6; dayOffset >= 0; dayOffset -= 1) {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() - dayOffset);

    students.forEach((student, idx) => {
      const cls = classMap.get(student.classId) || classMap.get('Class 1');
      const sec = sectionMap.get(`${cls.name}:${student.sectionId || 'A'}`) || sectionMap.get(`${cls.name}:A`);
      if (!cls || !sec) return;

      const roll = (idx + dayOffset * 7) % 25;
      let status = 'present';
      let arrivalTime = '08:00 AM';
      let remarks = '';

      if (roll === 0) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Absent';
      } else if (roll === 1) {
        status = 'late';
        arrivalTime = '08:25 AM';
        remarks = 'Arrived late';
      } else if (roll === 2) {
        status = 'leave';
        arrivalTime = '';
        remarks = 'Approved leave';
      }

      docs.push({
        studentId: student._id,
        schoolId,
        academicSessionId: session._id,
        classId: cls._id,
        sectionId: sec._id,
        date,
        status,
        arrivalTime,
        remarks,
        markedBy: actorUserId,
      });
    });
  }

  let inserted = 0;
  try {
    const result = await StudentAttendance.insertMany(docs, { ordered: false });
    inserted = result.length;
  } catch (err) {
    // Ignore duplicate key errors (code 11000) when re-running idempotently
    if (err && err.insertedDocs) {
      inserted = err.insertedDocs.length;
    } else if (!err || err.code !== 11000) {
      throw err;
    }
  }

  const totalAttendance = await StudentAttendance.countDocuments({ schoolId });
  return { inserted, totalAttendance };
}

async function seedFees(schoolId, actorUserId, session, classMap, sectionMap) {
  let tuitionCat = await FeeCategory.findOne({ schoolId, name: 'Tuition Fee' });
  if (!tuitionCat) {
    tuitionCat = await FeeCategory.create({
      name: 'Tuition Fee',
      description: 'Monthly academic tuition fee',
      schoolId,
      createdBy: actorUserId,
    });
  }

  let labCat = await FeeCategory.findOne({ schoolId, name: 'Library & Lab Fee' });
  if (!labCat) {
    labCat = await FeeCategory.create({
      name: 'Library & Lab Fee',
      description: 'Annual library, computer & science lab charges',
      schoolId,
      createdBy: actorUserId,
    });
  }

  const structureMap = new Map();
  for (let level = 1; level <= 12; level += 1) {
    const className = `Class ${level}`;
    const cls = classMap.get(className);
    const structureName = `${className} Monthly Fee`;
    let structure = await FeeStructure.findOne({
      schoolId,
      academicSessionId: session._id,
      classId: cls._id,
      name: structureName,
    });
    if (!structure) {
      const tuitionAmt = 2500 + level * 250;
      const labAmt = 500 + level * 50;
      structure = await FeeStructure.create({
        name: structureName,
        academicSessionId: session._id,
        classId: cls._id,
        feeItems: [
          { categoryId: tuitionCat._id, categoryName: tuitionCat.name, amount: tuitionAmt, frequency: 'Monthly', dueDay: 10 },
          { categoryId: labCat._id, categoryName: labCat.name, amount: labAmt, frequency: 'Monthly', dueDay: 10 },
        ],
        dueDate: new Date('2026-12-10T00:00:00.000Z'),
        description: `Standard fee structure for ${className}`,
        schoolId,
        status: 'active',
        createdBy: actorUserId,
      });
    }
    structureMap.set(className, structure);
  }

  const students = await Student.find({ schoolId, isDeleted: false }).sort({ createdAt: 1 }).limit(36).lean();
  let invoicesCreated = 0;
  let paymentsCreated = 0;

  const now = new Date();
  const billingMonths = [-3, -2, -1, 0].map((offset) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 5));
    return {
      period: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
      issueDate: d,
      dueDate: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 10)),
      paymentDate: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 12)),
    };
  });

  for (let i = 0; i < students.length; i += 1) {
    const student = students[i];
    const cls = classMap.get(student.classId) || classMap.get('Class 1');
    const sec = sectionMap.get(`${cls.name}:${student.sectionId || 'A'}`) || sectionMap.get(`${cls.name}:A`);
    const structure = structureMap.get(cls.name) || structureMap.get('Class 1');

    let assignment = await StudentFeeAssignment.findOne({
      schoolId,
      studentId: student._id,
      feeStructureId: structure._id,
      academicSessionId: session._id,
    });
    if (!assignment) {
      assignment = await StudentFeeAssignment.create({
        studentId: student._id,
        feeStructureId: structure._id,
        academicSessionId: session._id,
        schoolId,
        status: 'active',
        createdBy: actorUserId,
      });
    }

    const subtotal = structure.feeItems.reduce((sum, item) => sum + item.amount, 0);
    const items = structure.feeItems.map((item) => ({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      amount: item.amount,
      frequency: item.frequency,
      description: item.description,
    }));

    // Create 2 billing periods per student across the 4-month window
    const studentMonths = [billingMonths[i % 2], billingMonths[(i % 2) + 2]];
    for (let mIdx = 0; mIdx < studentMonths.length; mIdx += 1) {
      const bm = studentMonths[mIdx];
      const existingInv = await FeeInvoice.findOne({
        schoolId,
        feeAssignmentId: assignment._id,
        billingPeriod: bm.period,
      });
      if (existingInv) continue;

      const invoiceNumber = `DEMO-INV-${bm.period.replace('-', '')}-${String(i + 1).padStart(3, '0')}`;
      let status = 'Paid';
      let amountPaid = subtotal;
      let balanceAmount = 0;

      if (mIdx === 1 && i % 4 === 1) {
        status = 'Partially Paid';
        amountPaid = Math.round(subtotal * 0.5);
        balanceAmount = subtotal - amountPaid;
      } else if (mIdx === 1 && i % 4 === 2) {
        status = 'Overdue';
        amountPaid = 0;
        balanceAmount = subtotal;
      } else if (mIdx === 1 && i % 4 === 3) {
        status = 'Unpaid';
        amountPaid = 0;
        balanceAmount = subtotal;
      }

      const invoice = await FeeInvoice.create({
        invoiceNumber,
        studentId: student._id,
        feeAssignmentId: assignment._id,
        academicSessionId: session._id,
        classId: cls._id,
        sectionId: sec ? sec._id : null,
        billingPeriod: bm.period,
        items,
        subtotal,
        concessionAmount: 0,
        lateFeeAmount: 0,
        totalAmount: subtotal,
        amountPaid,
        balanceAmount,
        issueDate: bm.issueDate,
        dueDate: bm.dueDate,
        status,
        schoolId,
        createdBy: actorUserId,
      });
      invoicesCreated += 1;

      if (amountPaid > 0) {
        const receiptNumber = `DEMO-RCP-${bm.period.replace('-', '')}-${String(i + 1).padStart(3, '0')}`;
        const transactionReference = `TXN-DEMO-${bm.period.replace('-', '')}-${String(i + 1).padStart(3, '0')}`;
        await FeePayment.create({
          receiptNumber,
          invoiceId: invoice._id,
          studentId: student._id,
          amount: amountPaid,
          previousBalance: subtotal,
          remainingBalance: balanceAmount,
          paymentMethod: PAYMENT_METHODS[i % PAYMENT_METHODS.length],
          transactionReference,
          paymentDate: bm.paymentDate,
          remarks: 'Demo fee payment',
          paymentStatus: 'Verified',
          recordedBy: actorUserId,
          verifiedBy: actorUserId,
          verifiedAt: bm.paymentDate,
          schoolId,
        });
        paymentsCreated += 1;
      }
    }
  }

  return { invoicesCreated, paymentsCreated };
}

async function main() {
  try {
    await connectDatabase();
    const schoolId = await resolveTargetSchoolId();
    const actorUserId = await resolveActorUserId(schoolId);
    const { session, classMap, sectionMap } = await ensureAcademicStructure(schoolId);

    const teacherRes = await seedTeachers(schoolId);
    const attendanceRes = await seedAttendance(schoolId, actorUserId, session, classMap, sectionMap);
    const feeRes = await seedFees(schoolId, actorUserId, session, classMap, sectionMap);

    console.log(
      `Demo seed complete for schoolId=${schoolId}: ` +
      `teachers(inserted=${teacherRes.inserted}, skipped=${teacherRes.skipped}, total=${teacherRes.totalTeachers}), ` +
      `attendance(inserted=${attendanceRes.inserted}, total=${attendanceRes.totalAttendance}), ` +
      `fees(invoicesCreated=${feeRes.invoicesCreated}, paymentsCreated=${feeRes.paymentsCreated})`
    );
  } catch (err) {
    console.error('Demo seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main();
