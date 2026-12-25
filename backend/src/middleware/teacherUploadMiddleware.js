const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const TEACHER_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/teachers');
const MAX_PHOTO_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const IMAGE_MIME_EXT = Object.freeze({
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
});

const DOC_MIME_EXT = Object.freeze({
  ...IMAGE_MIME_EXT,
  'application/pdf': '.pdf',
});

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_DOC_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

function ensureTeacherUploadDir() {
  if (!fs.existsSync(TEACHER_UPLOAD_DIR)) {
    fs.mkdirSync(TEACHER_UPLOAD_DIR, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    ensureTeacherUploadDir();
    cb(null, TEACHER_UPLOAD_DIR);
  },
  filename(req, file, cb) {
    const extMap = file.fieldname === 'profilePhoto' ? IMAGE_MIME_EXT : DOC_MIME_EXT;
    const safeExt = extMap[file.mimetype] || '';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

function fileFilter(req, file, cb) {
  const originalExt = path.extname(file.originalname || '').toLowerCase();

  if (file.fieldname === 'profilePhoto') {
    if (!IMAGE_MIME_EXT[file.mimetype] || !ALLOWED_IMAGE_EXTS.has(originalExt)) {
      const err = new Error('Profile photo must be a JPG, PNG, or WebP image.');
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  }

  if (!DOC_MIME_EXT[file.mimetype] || !ALLOWED_DOC_EXTS.has(originalExt)) {
    const err = new Error('Documents must be PDF, JPG, PNG, or WebP files.');
    err.status = 400;
    return cb(err);
  }

  return cb(null, true);
}

const uploader = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_DOCUMENT_SIZE_BYTES,
    files: 7,
  },
}).fields([
  { name: 'profilePhoto', maxCount: 1 },
  { name: 'resume', maxCount: 1 },
  { name: 'qualificationCertificate', maxCount: 1 },
  { name: 'idProof', maxCount: 1 },
  { name: 'otherDocuments', maxCount: 3 },
]);

function sanitizeOriginalName(name) {
  const base = path.basename(String(name || 'document')).replace(/[^\w.\- ()]/g, '_');
  return base.slice(0, 200) || 'document';
}

function collectFiles(filesObj) {
  if (!filesObj || typeof filesObj !== 'object') return [];
  return Object.values(filesObj).flat().filter(Boolean);
}

function resolveSafeTeacherFilePath(storedName) {
  if (!storedName || typeof storedName !== 'string') return null;
  const base = path.basename(storedName);
  if (base !== storedName || !/^[a-f0-9-]{36}\.(jpg|jpeg|png|webp|pdf)$/i.test(base)) {
    return null;
  }
  const resolved = path.resolve(TEACHER_UPLOAD_DIR, base);
  if (!resolved.startsWith(TEACHER_UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

function safeDeleteTeacherFile(storedName) {
  const target = resolveSafeTeacherFilePath(storedName);
  if (!target) return;
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // Ignore cleanup errors
  }
}

function cleanupTeacherUploads(filesObj) {
  collectFiles(filesObj).forEach((f) => safeDeleteTeacherFile(f.filename));
}

function uploadTeacherFiles(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  uploader(req, res, (err) => {
    if (err) {
      cleanupTeacherUploads(req.files);
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            message: 'File size exceeds the maximum limit (2 MB for photos, 5 MB for documents).',
          });
        }
        return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
      }
      return res.status(err.status || 400).json({ success: false, message: err.message || 'Invalid upload.' });
    }

    const photo = req.files && req.files.profilePhoto && req.files.profilePhoto[0];
    if (photo && photo.size > MAX_PHOTO_SIZE_BYTES) {
      cleanupTeacherUploads(req.files);
      return res.status(400).json({ success: false, message: 'Profile photo must be 2 MB or smaller.' });
    }

    return next();
  });
}

module.exports = {
  TEACHER_UPLOAD_DIR,
  sanitizeOriginalName,
  resolveSafeTeacherFilePath,
  safeDeleteTeacherFile,
  cleanupTeacherUploads,
  uploadTeacherFiles,
};
