const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const LEAVE_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/leaves');
const MAX_DOC_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const DOC_MIME_EXT = Object.freeze({
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
});
const ALLOWED_EXTS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);

function ensureLeaveUploadDir() {
  if (!fs.existsSync(LEAVE_UPLOAD_DIR)) {
    fs.mkdirSync(LEAVE_UPLOAD_DIR, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    ensureLeaveUploadDir();
    cb(null, LEAVE_UPLOAD_DIR);
  },
  filename(req, file, cb) {
    const ext = DOC_MIME_EXT[file.mimetype] || '';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const uploader = multer({
  storage,
  limits: { fileSize: MAX_DOC_SIZE_BYTES, files: 1 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!DOC_MIME_EXT[file.mimetype] || !ALLOWED_EXTS.has(ext)) {
      const err = new Error('Supporting document must be a PDF, JPG, PNG, or WebP file.');
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  },
}).single('supportingDocument');

function sanitizeOriginalName(name) {
  return path.basename(String(name || 'document')).replace(/[^\w.\- ()]/g, '_').slice(0, 200) || 'document';
}

function resolveSafeLeaveFilePath(storedName) {
  if (!storedName || typeof storedName !== 'string') return null;
  const base = path.basename(storedName);
  if (base !== storedName || !/^[a-f0-9-]{36}\.(jpg|jpeg|png|webp|pdf)$/i.test(base)) {
    return null;
  }
  const resolved = path.resolve(LEAVE_UPLOAD_DIR, base);
  if (!resolved.startsWith(LEAVE_UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

function safeDeleteLeaveFile(storedName) {
  const target = resolveSafeLeaveFilePath(storedName);
  if (!target) return;
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // Ignore cleanup errors
  }
}

function uploadLeaveDocument(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  uploader(req, res, (err) => {
    if (err) {
      if (req.file) safeDeleteLeaveFile(req.file.filename);
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, message: 'Supporting document must be 5 MB or smaller.' });
      }
      return res.status(err.status || 400).json({ success: false, message: err.message || 'Invalid file upload.' });
    }
    return next();
  });
}

module.exports = {
  LEAVE_UPLOAD_DIR,
  sanitizeOriginalName,
  resolveSafeLeaveFilePath,
  safeDeleteLeaveFile,
  uploadLeaveDocument,
};
