/**
 * Idempotent migration script: converts legacy 24-character MongoDB ObjectId `schoolId`
 * values across ALL SmartSchool collections to unique auto-generated 7-character codes.
 *
 * Usage:
 *   node scripts/migrateSchoolIds.js --dry-run   # Preview changes only (no writes)
 *   node scripts/migrateSchoolIds.js             # Apply migration to MongoDB
 *
 * Safe to re-run: values that are already valid 7-character codes are skipped.
 */
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const {
  isValidSchoolId,
  generateSchoolId,
  normalizeSchoolId,
} = require('../src/utils/validators');

const OLD_OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

function isLegacySchoolId(val) {
  if (val === null || val === undefined) return false;
  if (val instanceof mongoose.Types.ObjectId) return true;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (isValidSchoolId(trimmed)) return false;
    return OLD_OBJECT_ID_REGEX.test(trimmed);
  }
  return false;
}

function keyForValue(val) {
  return String(val).trim().toLowerCase();
}

async function runMigration() {
  const isDryRun = process.argv.includes('--dry-run');

  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not configured in backend/.env.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;

  try {
    const collections = await db.listCollections().toArray();
    const mapping = new Map(); // oldLowerHex -> new7CharCode
    const usedCodes = new Set();

    // Pre-load any already-valid 7-char codes so newly generated codes never collide
    const schoolDocs = collections.some((c) => c.name === 'schools')
      ? await db.collection('schools').find({}, { projection: { schoolId: 1 } }).toArray()
      : [];
    schoolDocs.forEach((doc) => {
      if (isValidSchoolId(doc.schoolId)) usedCodes.add(normalizeSchoolId(doc.schoolId));
    });

    const allocateUniqueCode = () => {
      for (let i = 0; i < 100; i += 1) {
        const candidate = generateSchoolId();
        if (!usedCodes.has(candidate)) {
          usedCodes.add(candidate);
          return candidate;
        }
      }
      throw new Error('Could not allocate unique 7-character schoolId code.');
    };

    // Pass 1: discover every distinct legacy schoolId across all collections
    const collectionCounts = [];
    for (const colInfo of collections) {
      if (colInfo.name.startsWith('system.')) continue;
      const col = db.collection(colInfo.name);
      const distinctVals = await col.distinct('schoolId', { schoolId: { $ne: null } });
      let legacyCount = 0;
      for (const val of distinctVals) {
        if (isValidSchoolId(val)) continue;
        if (isLegacySchoolId(val)) {
          const k = keyForValue(val);
          if (!mapping.has(k)) {
            mapping.set(k, allocateUniqueCode());
          }
          legacyCount += 1;
        }
      }
      if (legacyCount > 0) {
        collectionCounts.push({ collection: colInfo.name, distinctLegacy: legacyCount });
      }
    }

    console.log(`\n=== SmartSchool schoolId Migration (${isDryRun ? 'DRY RUN — NO CHANGES WRITTEN' : 'LIVE APPLY'}) ===`);
    if (mapping.size === 0) {
      console.log('No legacy 24-character schoolId values found. Database is already migrated (idempotent check passed).');
      return;
    }

    console.log('\nSchool ID Mapping Table:');
    console.table(
      Array.from(mapping.entries()).map(([oldId, newCode]) => ({
        oldSchoolId: oldId,
        newSchoolCode: newCode,
      }))
    );

    console.log('\nCollections Affected:');
    console.table(collectionCounts);

    // Pass 2: apply updates unless --dry-run
    if (isDryRun) {
      console.log('\nDry run complete. Re-run without --dry-run to apply these changes.');
      return;
    }

    let totalUpdated = 0;
    for (const colInfo of collections) {
      if (colInfo.name.startsWith('system.')) continue;
      const col = db.collection(colInfo.name);
      for (const [oldHex, newCode] of mapping.entries()) {
        const filters = [{ schoolId: oldHex }];
        if (OLD_OBJECT_ID_REGEX.test(oldHex)) {
          filters.push({ schoolId: new mongoose.Types.ObjectId(oldHex) });
        }
        const result = await col.updateMany(
          { $or: filters },
          { $set: { schoolId: newCode } }
        );
        if (result.modifiedCount > 0) {
          totalUpdated += result.modifiedCount;
          console.log(`Updated ${result.modifiedCount} doc(s) in ${colInfo.name}: ${oldHex} -> ${newCode}`);
        }
      }
    }

    console.log(`\nMigration complete. Total documents updated: ${totalUpdated}`);
    console.log('Share the new 7-character school codes above with your school administrators.');
  } finally {
    await mongoose.connection.close();
  }
}

runMigration().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
