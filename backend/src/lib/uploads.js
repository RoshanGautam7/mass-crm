const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');
const config = require('../config');
const { getSetting } = require('./settings');

// Uploaded files, for shipments and for parties. One set of rules for all of them:
// size and allowed types come from settings, the real content must match the type,
// the name on disk is random, and files live outside any web folder.
const fail = (status, message) => Object.assign(new Error(message), { status });

// What each allowed file type must start with, so a renamed file is caught.
const FILE_TYPES = {
  pdf: { start: [0x25, 0x50, 0x44, 0x46], mime: 'application/pdf' },
  jpg: { start: [0xff, 0xd8, 0xff], mime: 'image/jpeg' },
  jpeg: { start: [0xff, 0xd8, 0xff], mime: 'image/jpeg' },
  png: { start: [0x89, 0x50, 0x4e, 0x47], mime: 'image/png' },
};

async function limits() {
  const allowed = String((await getSetting('upload.allowedTypes')) || 'pdf,jpg,png')
    .split(',').map((t) => t.trim().toLowerCase().replace('.', '')).filter((t) => FILE_TYPES[t]);
  if (allowed.includes('jpg') && !allowed.includes('jpeg')) allowed.push('jpeg');
  const maxMb = Number(await getSetting('upload.maxMb')) || 10;
  return { allowed, maxMb };
}

const cleanName = (name) => path.basename(String(name)).replace(/[^\w.\- ()]/g, '_').slice(0, 150) || 'file';

// Reads the one file sent as "file" and checks it. Returns { buffer, ext, size, originalName }.
// Nothing is saved yet.
async function receiveFile(req, res, options = {}) {
  const settings = await limits();
  // A caller can narrow the allowed types and the size, for example a profile photo.
  const allowed = options.only ? settings.allowed.filter((t) => options.only.includes(t)) : settings.allowed;
  const maxMb = options.maxMb ? Math.min(options.maxMb, settings.maxMb) : settings.maxMb;
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxMb * 1024 * 1024, files: 1 } }).single('file');
  await new Promise((resolve, reject) => upload(req, res, (err) => {
    if (err && err.code === 'LIMIT_FILE_SIZE') return reject(fail(400, `That file is bigger than ${maxMb} MB.`));
    return err ? reject(err) : resolve();
  }));

  const file = req.file;
  if (!file) throw fail(400, 'Choose a file to upload.');
  const ext = path.extname(file.originalname).slice(1).toLowerCase();
  const kind = FILE_TYPES[ext];
  if (!kind || !allowed.includes(ext)) throw fail(400, `Only ${allowed.join(', ').toUpperCase()} files are allowed.`);
  if (!kind.start.every((byte, i) => file.buffer[i] === byte)) throw fail(400, `That file is not really a ${ext.toUpperCase()} file.`);
  return { buffer: file.buffer, ext, size: file.size, originalName: cleanName(file.originalname) };
}

// The full path of a stored file, which must be inside the uploads folder.
function storedPath(relative) {
  const file = path.resolve(config.uploadDir, relative);
  if (!file.startsWith(config.uploadDir + path.sep)) throw fail(400, 'Bad file path.');
  return file;
}

// Saves under a random name inside a folder such as 12 or parties/5. Returns the path to keep in the database.
async function storeFile(folder, upload) {
  const stored = `${folder}/${crypto.randomBytes(16).toString('hex')}.${upload.ext}`;
  const target = storedPath(stored);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, upload.buffer);
  return stored;
}

const removeStored = (relative) => fs.rm(storedPath(relative), { force: true });
const removeFolder = (folder) => fs.rm(storedPath(folder), { recursive: true, force: true });

// The path of a stored file for sending, or a 404 when it is missing on the server.
async function existingFile(relative) {
  const file = storedPath(relative);
  await fs.access(file).catch(() => { throw fail(404, 'The file is missing on the server.'); });
  return file;
}

function sendFile(res, file, downloadName) {
  res.type(FILE_TYPES[path.extname(file).slice(1)]?.mime || 'application/octet-stream');
  res.download(file, downloadName);
}

module.exports = { limits, receiveFile, storeFile, removeStored, removeFolder, existingFile, sendFile };
