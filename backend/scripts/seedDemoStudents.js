/**
 * Seed 50 realistic demo students into MongoDB Atlas.
 * Safe to run multiple times (skips existing admission numbers in the target school).
 *
 * Usage:
 *   npm run seed:demo-students
 *   node scripts/seedDemoStudents.js [7-CHAR-SCHOOL-ID]
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const connectDatabase = require('../src/config/database');
const School = require('../src/models/School');
const Student = require('../src/models/Student');
const User = require('../src/models/User');
const { normalizeSchoolId, isValidSchoolId } = require('../src/utils/validators');

const FIRST_NAMES_MALE = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan',
  'Shaurya', 'Atharv', 'Advik', 'Pranav', 'Rohan', 'Kabir', 'Karan', 'Devansh', 'Yash', 'Harsh',
  'Nikhil', 'Siddharth', 'Anirudh', 'Tanmay', 'Manav',
];

const FIRST_NAMES_FEMALE = [
  'Ananya', 'Diya', 'Saanvi', 'Aadhya', 'Pari', 'Myra', 'Ira', 'Anvi', 'Prisha', 'Riya',
  'Kavya', 'Meera', 'Nandini', 'Shruti', 'Pooja', 'Tanvi', 'Ishita', 'Neha', 'Sneha', 'Aditi',
  'Kritika', 'Muskan', 'Niharika', 'Palak', 'Simran',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Gupta', 'Patel', 'Singh', 'Kumar', 'Yadav', 'Joshi', 'Mehta', 'Nair',
  'Reddy', 'Rao', 'Mishra', 'Tiwari', 'Chauhan', 'Bansal', 'Agarwal', 'Kapoor', 'Malhotra', 'Iyer',
];

const CITIES = [
  { city: 'Jaipur', state: 'Rajasthan', postalCode: '302001' },
  { city: 'Lucknow', state: 'Uttar Pradesh', postalCode: '226001' },
  { city: 'Pune', state: 'Maharashtra', postalCode: '411001' },
  { city: 'Bengaluru', state: 'Karnataka', postalCode: '560001' },
  { city: 'Ahmedabad', state: 'Gujarat', postalCode: '380001' },
];

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const CLASSES = [
  'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6',
  'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12',
];
const SECTIONS = ['A', 'B', 'C'];

async function resolveTargetSchoolId() {
  const argCode = normalizeSchoolId(process.argv[2] || process.env.DEMO_SCHOOL_ID || '');
  if (argCode) {
    if (!isValidSchoolId(argCode)) {
      throw new Error('Provided schoolId must be a 7-character code (A-Z and 0-9).');
    }
    const existing = await School.findOne({ schoolId: argCode }).lean();
    if (!existing) {
      await School.create({
        schoolId: argCode,
        name: `SmartSchool Demo Academy (${argCode})`,
      });
    }
    return argCode;
  }

  const school = await School.findOne({}).sort({ createdAt: 1 }).lean();
  if (school && isValidSchoolId(school.schoolId)) {
    return normalizeSchoolId(school.schoolId);
  }

  const scopedUser = await User.findOne({ schoolId: { $ne: null } }).sort({ createdAt: 1 }).lean();
  if (scopedUser && isValidSchoolId(scopedUser.schoolId)) {
    return normalizeSchoolId(scopedUser.schoolId);
  }

  const existingStudent = await Student.findOne({ isDeleted: false }).sort({ createdAt: 1 }).lean();
  if (existingStudent && isValidSchoolId(existingStudent.schoolId)) {
    return normalizeSchoolId(existingStudent.schoolId);
  }

  const generated = await School.generateUniqueSchoolId();
  await School.create({
    schoolId: generated,
    name: 'SmartSchool Demo Academy',
  });
  return generated;
}

function buildDemoStudents(schoolId, count = 50) {
  const students = [];
  for (let i = 1; i <= count; i += 1) {
    const isFemale = i % 2 === 0;
    const firstName = isFemale
      ? FIRST_NAMES_FEMALE[(i - 1) % FIRST_NAMES_FEMALE.length]
      : FIRST_NAMES_MALE[(i - 1) % FIRST_NAMES_MALE.length];
    const lastName = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const admissionNumber = `DEMO-2026-${String(i).padStart(4, '0')}`;
    const classIndex = (i - 1) % CLASSES.length;
    const section = SECTIONS[(i - 1) % SECTIONS.length];
    const loc = CITIES[(i - 1) % CITIES.length];

    const birthYear = 2019 - classIndex;
    const birthMonth = String(((i - 1) % 12) + 1).padStart(2, '0');
    const birthDay = String(((i * 5) % 27) + 1).padStart(2, '0');
    const dateOfBirth = new Date(`${birthYear}-${birthMonth}-${birthDay}T00:00:00.000Z`);

    const admissionDay = String(((i * 2) % 28) + 1).padStart(2, '0');
    const admissionDate = new Date(`2026-04-${admissionDay}T00:00:00.000Z`);

    const parentFirst = isFemale ? 'Sunita' : 'Rajesh';
    const relationship = isFemale ? 'Mother' : 'Father';
    const status = i % 15 === 0 ? 'Inactive' : 'Active';

    students.push({
      admissionNumber,
      firstName,
      middleName: '',
      lastName,
      dateOfBirth,
      gender: isFemale ? 'Female' : 'Male',
      bloodGroup: BLOOD_GROUPS[i % BLOOD_GROUPS.length],
      email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${i}@student.smartschool.demo`,
      phone: `+91 98${String(10000000 + i * 13579).slice(0, 8)}`,
      address: `${10 + i} Vidya Nagar, Sector ${(i % 9) + 1}`,
      city: loc.city,
      state: loc.state,
      postalCode: loc.postalCode,
      parentName: `${parentFirst} ${lastName}`,
      parentEmail: `parent.${firstName.toLowerCase()}.${i}@family.smartschool.demo`,
      parentPhone: `+91 97${String(20000000 + i * 24681).slice(0, 8)}`,
      guardianRelationship: relationship,
      schoolId,
      academicSession: '2026-2027',
      classId: CLASSES[classIndex],
      sectionId: section,
      rollNumber: String(Math.ceil(i / CLASSES.length)).padStart(2, '0'),
      admissionDate,
      status,
    });
  }
  return students;
}

async function main() {
  try {
    await connectDatabase();
    const schoolId = await resolveTargetSchoolId();
    const candidates = buildDemoStudents(schoolId, 50);

    const existing = await Student.find(
      {
        schoolId,
        admissionNumber: { $in: candidates.map((s) => s.admissionNumber) },
      },
      { admissionNumber: 1 }
    ).lean();
    const existingSet = new Set(existing.map((e) => e.admissionNumber));

    const toInsert = candidates.filter((s) => !existingSet.has(s.admissionNumber));
    let insertedCount = 0;
    if (toInsert.length > 0) {
      const inserted = await Student.insertMany(toInsert, { ordered: false });
      insertedCount = inserted.length;
    }

    // Update any existing demo students from Grade N -> Class N across Class 1..12
    let updatedCount = 0;
    for (const candidate of candidates) {
      if (existingSet.has(candidate.admissionNumber)) {
        const res = await Student.updateOne(
          { schoolId, admissionNumber: candidate.admissionNumber, classId: { $ne: candidate.classId } },
          { $set: { classId: candidate.classId } }
        );
        if (res.modifiedCount > 0) updatedCount += 1;
      }
    }

    const totalInSchool = await Student.countDocuments({ schoolId, isDeleted: false });
    console.log(
      `Demo students seed complete: schoolId=${schoolId}, inserted=${insertedCount}, updated=${updatedCount}, skipped=${existingSet.size - updatedCount}, totalActiveStudentsInSchool=${totalInSchool}`
    );
  } catch (err) {
    console.error('Demo student seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main();
