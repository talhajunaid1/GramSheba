// File uploads: only JPG, PNG and PDF; size-limited; random file names; content checked by magic bytes;
// stored outside the public web folder and served only through permission-checked routes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');

const TYPES = {
  '.jpg': { mime: ['image/jpeg'], magic: [[0xff, 0xd8, 0xff]] },
  '.jpeg': { mime: ['image/jpeg'], magic: [[0xff, 0xd8, 0xff]] },
  '.png': { mime: ['image/png'], magic: [[0x89, 0x50, 0x4e, 0x47]] },
  '.pdf': { mime: ['application/pdf'], magic: [[0x25, 0x50, 0x44, 0x46]] }
};

function make(subdir, { images = false, maxFiles = 6 } = {}) {
  const dir = path.join(config.UPLOAD_DIR, subdir);
  fs.mkdirSync(dir, { recursive: true });
  const allowed = images ? ['.jpg', '.jpeg', '.png'] : Object.keys(TYPES);
  return multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + path.extname(file.originalname).toLowerCase())
    }),
    limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: maxFiles },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!allowed.includes(ext) || !TYPES[ext].mime.includes(file.mimetype)) {
        const err = new Error(`Only ${allowed.join(', ').toUpperCase().replace(/\./g, '')} files are allowed`);
        err.status = 400; err.bn = `শুধু ${allowed.join(', ').toUpperCase().replace(/\./g, '')} ফাইল গ্রহণযোগ্য`;
        return cb(err);
      }
      cb(null, true);
    }
  });
}

// Verify the real file content matches its extension; removes files that do not.
function checkMagic(files) {
  const bad = [];
  for (const f of files || []) {
    const t = TYPES[path.extname(f.filename).toLowerCase()];
    const head = Buffer.alloc(8);
    const fd = fs.openSync(f.path, 'r'); fs.readSync(fd, head, 0, 8, 0); fs.closeSync(fd);
    if (!t || !t.magic.some(m => m.every((b, i) => head[i] === b))) bad.push(f);
  }
  if (bad.length) {
    (files || []).forEach(f => { try { fs.unlinkSync(f.path); } catch (_) {} });
    const err = new Error('A file does not match its type (it may be renamed or damaged)');
    err.status = 400; err.bn = 'একটি ফাইলের ধরন সঠিক নয় (নাম পরিবর্তিত বা ক্ষতিগ্রস্ত হতে পারে)';
    throw err;
  }
}

const filePath = (subdir, name) => {
  const safe = path.basename(String(name || ''));
  return path.join(config.UPLOAD_DIR, subdir, safe);
};

module.exports = { make, checkMagic, filePath, MAX_MB: config.MAX_UPLOAD_MB };
