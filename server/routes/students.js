/**
 * Anonymous students.
 *
 * A student is only a random code (e.g. "SCH-7K3Q") plus the study group they
 * were randomly assigned to. No names, emails or other personal data.
 *
 * Group assignment uses permuted blocks of 4 (2 scaffold + 2 standard, shuffled)
 * so the groups stay balanced while each assignment remains random.
 */
import { Router } from 'express';
import crypto from 'node:crypto';
import { db, save, now } from '../db.js';
import { AppError, wrap } from '../errors.js';

export const GROUPS = ['scaffold', 'standard'];
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion

function randomCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return `SCH-${s}`;
}

/** Draw the next group from the current shuffled block. */
export function nextGroup() {
  const meta = db().meta;
  if (!meta.groupBlock?.length) {
    const block = ['scaffold', 'scaffold', 'standard', 'standard'];
    for (let i = block.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [block[i], block[j]] = [block[j], block[i]];
    }
    meta.groupBlock = block;
  }
  return meta.groupBlock.shift();
}

export function findStudent(code) {
  const c = String(code || '').trim().toUpperCase();
  return db().students.find((s) => s.code === c);
}

export function requireStudent(code) {
  const s = findStudent(code);
  if (!s) throw new AppError(404, 'We could not find that student code. Check it and try again.');
  return s;
}

const router = Router();

/** Create a new anonymous student (requires consent) or resume with a code. */
router.post('/', wrap(async (req, res) => {
  const { code, consent, practiceOnly } = req.body || {};
  if (code) {
    const s = requireStudent(code);
    return res.json({ code: s.code, group: s.group, resumed: true });
  }
  if (consent !== true) throw new AppError(400, 'Please read and accept the consent information first.');
  let c;
  do { c = randomCode(); } while (findStudent(c));
  // Practice-only codes (not in the study) do not take part in randomisation.
  const student = { code: c, group: practiceOnly === true ? 'practice' : nextGroup(), consentAt: now(), createdAt: now() };
  db().students.push(student);
  save();
  res.status(201).json({ code: student.code, group: student.group, resumed: false });
}));

export default router;
