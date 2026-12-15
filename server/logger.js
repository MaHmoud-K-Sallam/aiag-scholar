/**
 * Interaction logging.
 *
 * Every event: { id, ts, code, sessionId, group, passageId, type, data }.
 *
 * "Help requests" are events where the student received AI help. Each carries
 * data.attemptedFirst (true/false). These feed the two indices:
 *   offloading index = help requests made BEFORE any own attempt / all help requests
 *   scaffold index   = help requests made AFTER an own attempt   / all help requests
 */
import { db, save, newId, now } from './db.js';

export const HELP_TYPES = new Set([
  'vocab_lookup',      // definition requested (after a guess or "I don't know")
  'arabic_hint',       // Arabic hint revealed
  'sentence_split',    // sentence broken down by the AI
  'socratic_hint',     // a hint level requested
  'socratic_reveal',   // answer revealed (always after attempt + hint)
  'study_guide_compare', // AI study guide shown (always after the student's own guide)
  'simplify_paragraph',  // section rewritten in easy English (B1/A2)
  'easy_summary',        // practice only: whole-text summary in easy English
  'standard_summary',  // Standard AI: plain summary
  'standard_translate',// Standard AI: plain translation
]);

/** Client-side events the browser may log directly (everything else is logged by the server). */
export const CLIENT_EVENT_TYPES = new Set(['check_ai', 'word_click', 'sentence_click', 'mode_change', 'word_saved_view']);

export function logEvent(session, type, data = {}, { persist = true } = {}) {
  const ev = {
    id: newId('e'),
    ts: now(),
    code: session.code,
    sessionId: session.id,
    group: session.group,
    passageId: session.passageId,
    mode: session.practice ? 'practice' : 'study',
    type,
    data,
  };
  db().events.push(ev);
  if (persist) save();
  return ev;
}
