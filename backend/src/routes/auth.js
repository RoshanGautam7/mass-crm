const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const prisma = require('../db');
const config = require('../config');
const { loadAccess } = require('../lib/permissions');
const { authenticate } = require('../middleware/auth');
const { toDateText, PERMANENT_START, PERMANENT_END } = require('../lib/dates');
const { receiveFile, storeFile, removeStored, existingFile } = require('../lib/uploads');

const router = express.Router();

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

const loginLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  message: { message: 'Too many tries. Please wait a minute.' },
});

async function issueTokens(userId) {
  const accessToken = jwt.sign({ sub: userId }, config.accessSecret, { expiresIn: `${config.accessMinutes}m` });
  const refreshToken = crypto.randomBytes(48).toString('hex');
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hash(refreshToken),
      expiresAt: new Date(Date.now() + config.refreshDays * 86400000),
    },
  });
  return { accessToken, refreshToken };
}

async function profile(userId) {
  const access = await loadAccess(userId);
  const u = access.user;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    jobTitle: u.jobTitle,
    hasPhoto: !!u.photoPath,
    // The roles that count today. Someone whose access has ended or not started has none.
    roles: access.roles,
    role: access.roles.length ? access.roles.join(', ') : 'No access right now',
    isSuperAdmin: access.isSuperAdmin,
    permissions: access.list(),
    canSeeCost: access.canSeeCost,
    canSeeSelling: access.canSeeSelling,
  };
}

const loginBody = z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(1, 'Enter your password') });

router.post('/login', loginLimit, async (req, res, next) => {
  try {
    const { email, password } = loginBody.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    const wrong = { message: 'Email or password is not right.' };

    if (!user || !user.active) return res.status(401).json(wrong);
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(423).json({ message: 'Too many wrong tries. This account is locked for a while. Try again later.' });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      const failed = user.failedLogins + 1;
      const lock = failed >= config.maxFailedLogins;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLogins: lock ? 0 : failed,
          lockedUntil: lock ? new Date(Date.now() + config.lockMinutes * 60000) : null,
        },
      });
      return res.status(401).json(wrong);
    }

    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await prisma.logAction('login', 'User', user.id);
    const tokens = await issueTokens(user.id);
    res.json({ ...tokens, user: await profile(user.id) });
  } catch (err) {
    next(err);
  }
});

// Each refresh token works once. A new pair is returned.
router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
    const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hash(refreshToken) } });
    if (!row || row.revokedAt || row.expiresAt < new Date()) {
      return res.status(401).json({ message: 'Your session has ended. Please log in again.' });
    }
    await prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    const access = await loadAccess(row.userId);
    if (!access) return res.status(401).json({ message: 'This account is not active.' });
    res.json({ ...(await issueTokens(row.userId)), user: await profile(row.userId) });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().optional() }).parse(req.body);
    if (refreshToken) {
      await prisma.refreshToken.updateMany({ where: { tokenHash: hash(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
    }
    res.json({ message: 'Logged out.' });
  } catch (err) {
    next(err);
  }
});

// People change their own password here. Every other session is ended, this one gets fresh tokens.
// A wrong current password counts as a failed login, so a stolen session cannot be used to guess it.
const passwordBody = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(8, 'The new password needs at least 8 characters'),
});

router.post('/change-password', authenticate, loginLimit, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = passwordBody.parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(423).json({ message: 'Too many wrong tries. This account is locked for a while. Try again later.' });
    }
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      const failed = user.failedLogins + 1;
      const lock = failed >= config.maxFailedLogins;
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + config.lockMinutes * 60000) : null },
      });
      return res.status(400).json({ message: 'Your current password is not right.' });
    }
    if (newPassword === currentPassword) return res.status(400).json({ message: 'Choose a new password that is different from the current one.' });

    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 10), failedLogins: 0, lockedUntil: null } });
    await prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await prisma.logAction('password_change', 'User', user.id);
    res.json({ message: 'Your password has been changed.', ...(await issueTokens(user.id)) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    res.json(await profile(req.user.id));
  } catch (err) {
    next(err);
  }
});

// ---------- My profile ----------
// Everyone can change their own name, phone, job title and photo. The email is changed by an owner or admin.

const profileBody = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100, 'The name is too long'),
  phone: z.string().trim().max(30, 'The phone number is too long').optional().nullable(),
  jobTitle: z.string().trim().max(60, 'The job title is too long').optional().nullable(),
});

router.put('/me', authenticate, async (req, res, next) => {
  try {
    const { name, phone, jobTitle } = profileBody.parse(req.body);
    await prisma.user.update({ where: { id: req.user.id }, data: { name, phone: phone || null, jobTitle: jobTitle || null } });
    res.json(await profile(req.user.id));
  } catch (err) { next(err); }
});

// The person's own access list, to look at. Changing it is for owners and admins.
router.get('/me/access', authenticate, async (req, res, next) => {
  try {
    const rows = await prisma.userAccess.findMany({ where: { userId: req.user.id }, include: { role: true }, orderBy: { startDate: 'asc' } });
    const now = new Date();
    res.json(rows.map((a) => ({
      id: a.id,
      role: a.role.name,
      startDate: toDateText(a.startDate),
      endDate: toDateText(a.endDate),
      permanent: toDateText(a.startDate) <= PERMANENT_START && toDateText(a.endDate) >= PERMANENT_END,
      status: now < a.startDate ? 'upcoming' : now > a.endDate ? 'ended' : 'active',
    })));
  } catch (err) { next(err); }
});

// Photos are pictures only and small. A new one replaces the old one.
router.post('/me/photo', authenticate, async (req, res, next) => {
  try {
    const upload = await receiveFile(req, res, { only: ['jpg', 'jpeg', 'png'], maxMb: 3 });
    const stored = await storeFile(`avatars/${req.user.id}`, upload);
    const old = (await prisma.user.findUnique({ where: { id: req.user.id }, select: { photoPath: true } })).photoPath;
    await prisma.user.update({ where: { id: req.user.id }, data: { photoPath: stored } });
    if (old) await removeStored(old);
    res.json(await profile(req.user.id));
  } catch (err) { next(err); }
});

router.delete('/me/photo', authenticate, async (req, res, next) => {
  try {
    const old = (await prisma.user.findUnique({ where: { id: req.user.id }, select: { photoPath: true } })).photoPath;
    await prisma.user.update({ where: { id: req.user.id }, data: { photoPath: null } });
    if (old) await removeStored(old);
    res.json(await profile(req.user.id));
  } catch (err) { next(err); }
});

// Only the person's own photo, through the login check.
router.get('/me/photo', authenticate, async (req, res, next) => {
  try {
    const { photoPath } = await prisma.user.findUnique({ where: { id: req.user.id }, select: { photoPath: true } });
    if (!photoPath) return res.status(404).json({ message: 'You have no photo yet.' });
    res.sendFile(await existingFile(photoPath));
  } catch (err) { next(err); }
});

module.exports = router;
