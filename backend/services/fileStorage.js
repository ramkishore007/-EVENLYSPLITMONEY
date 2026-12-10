const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const env = require('../config/env');
const { badRequest } = require('../utils/http');

const SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b) => b.length > 8 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'application/pdf', ext: 'pdf', test: (b) => b.length > 4 && b.slice(0, 5).toString('latin1') === '%PDF-' },
];

/**
 * Detect the real file type from its first bytes (never trust the client's mimetype/extension).
 * @param {Buffer} buffer
 * @param {string[]} allowed mime types
 */
function sniff(buffer, allowed) {
  const hit = SIGNATURES.find((s) => s.test(buffer));
  if (!hit || !allowed.includes(hit.mime)) {
    throw badRequest(`Unsupported file. Allowed: ${allowed.map((m) => m.split('/')[1].toUpperCase().replace('JPEG', 'JPG/JPEG')).join(', ')}`, 'INVALID_FILE');
  }
  if (buffer.length > env.maxUploadBytes) throw badRequest(`File is larger than ${Math.round(env.maxUploadBytes / 1048576)} MB`, 'FILE_TOO_LARGE');
  return hit;
}

function dirFor(sub) {
  const dir = path.join(env.uploadDir, sub);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Save a validated buffer under uploads/<sub>/ with a random, unguessable name. */
async function saveBuffer(sub, buffer, ext) {
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  await fs.promises.writeFile(path.join(dirFor(sub), name), buffer, { mode: 0o600 });
  return name;
}

/** Resolve a stored file path safely (no path traversal). */
function resolveStored(sub, name) {
  const base = path.join(env.uploadDir, sub);
  const full = path.resolve(base, name);
  if (!full.startsWith(path.resolve(base) + path.sep)) throw badRequest('Invalid file reference');
  return full;
}

async function removeStored(sub, name) {
  try {
    await fs.promises.unlink(resolveStored(sub, name));
  } catch (e) {
    /* already gone */
  }
}

module.exports = { sniff, saveBuffer, resolveStored, removeStored };
