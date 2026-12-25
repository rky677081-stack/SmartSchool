const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const ASSIGNMENTS_DIR = path.resolve(__dirname, '../../uploads/assignments');
const SUBMISSIONS_DIR = path.resolve(__dirname, '../../uploads/submissions');
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per file
const MAX_FILES_PER_REQUEST = 5;

const ALLOWED_MIME_TO_EXT = Object.freeze({
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
});

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.zip',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.ps1', '.vbs', '.js', '.mjs', '.cjs',
  '.php', '.py', '.rb', '.pl', '.jar', '.msi', '.dll', '.scr', '.com',
  '.html', '.htm', '.svg',
]);

function getBaseDir(dirType) {
  return dirType === 'submissions' ? SUBMISSIONS_DIR : ASSIGNMENTS_DIR;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function sanitizeOriginalName(name) {
  return path.basename(String(name || 'attachment')).replace(/[^\w.\- ()]/g, '_').slice(0, 200) || 'attachment';
}

function isAllowedUploadFile(originalname, mimetype) {
  const ext = path.extname(String(originalname || '')).toLowerCase();
  if (!ext || BLOCKED_EXTENSIONS.has(ext)) return false;
  if (!ALLOWED_EXTENSIONS.has(ext)) return false;
  if (!ALLOWED_MIME_TO_EXT[mimetype]) return false;
  return true;
}

function createDiskUploader(dirType) {
  const targetDir = getBaseDir(dirType);
  const storage = multer.diskStorage({
    destination(req, file, cb) {
      ensureDir(targetDir);
      cb(null, targetDir);
    },
    filename(req, file, cb) {
      const ext = ALLOWED_MIME_TO_EXT[file.mimetype] || '';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });

  return multer({
    storage,
    limits: {
      fileSize: MAX_FILE_SIZE_BYTES,
      files: MAX_FILES_PER_REQUEST,
    },
    fileFilter(req, file, cb) {
      if (!isAllowedUploadFile(file.originalname, file.mimetype)) {
        const err = new Error(
          'Unsupported or unsafe file type. Allowed: PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, JPG, PNG, WebP, ZIP.'
        );
        err.status = 400;
        return cb(err);
      }
      return cb(null, true);
    },
  }).array('attachments', MAX_FILES_PER_REQUEST);
}

const assignmentUploader = createDiskUploader('assignments');
const submissionUploader = createDiskUploader('submissions');

function resolveSafeUploadPath(dirType, storedName) {
  if (!storedName || typeof storedName !== 'string') return null;
  const base = path.basename(storedName);
  if (
    base !== storedName ||
    !/^[a-f0-9-]{36}\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|jpg|jpeg|png|webp|zip)$/i.test(base)
  ) {
    return null;
  }
  const baseDir = getBaseDir(dirType);
  const resolved = path.resolve(baseDir, base);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function safeDeleteUploadFile(dirType, storedName) {
  const target = resolveSafeUploadPath(dirType, storedName);
  if (!target) return;
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // Ignore cleanup errors
  }
}

function cleanupUploadedFiles(dirType, files = []) {
  if (!Array.isArray(files)) return;
  files.forEach((f) => {
    if (f && f.filename) safeDeleteUploadFile(dirType, f.filename);
  });
}

function buildAttachmentMeta(files = [], downloadPrefix = '') {
  if (!Array.isArray(files)) return [];
  return files.map((f) => ({
    originalName: sanitizeOriginalName(f.originalname),
    storedName: f.filename,
    mimeType: f.mimetype,
    size: f.size,
    downloadUrl: downloadPrefix ? `${downloadPrefix}/${f.filename}` : '',
    uploadedAt: new Date(),
  }));
}

function wrapUpload(uploader, dirType) {
  return (req, res, next) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      return next();
    }

    uploader(req, res, (err) => {
      if (err) {
        cleanupUploadedFiles(dirType, req.files);
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ success: false, message: 'Each attachment must be 10 MB or smaller.' });
          }
          if (err.code === 'LIMIT_FILE_COUNT') {
            return res.status(400).json({ success: false, message: `You can upload at most ${MAX_FILES_PER_REQUEST} files at once.` });
          }
        }
        return res.status(err.status || 400).json({
          success: false,
          message: err.message || 'Invalid file upload.',
        });
      }
      return next();
    });
  };
}

module.exports = {
  ASSIGNMENTS_DIR,
  SUBMISSIONS_DIR,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_REQUEST,
  sanitizeOriginalName,
  isAllowedUploadFile,
  resolveSafeUploadPath,
  safeDeleteUploadFile,
  cleanupUploadedFiles,
  buildAttachmentMeta,
  uploadAssignmentFiles: wrapUpload(assignmentUploader, 'assignments'),
  uploadSubmissionFiles: wrapUpload(submissionUploader, 'submissions'),
};
