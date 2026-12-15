/**
 * Per-session metrics derived from the interaction log (feature 8).
 *
 * Offloading index = help requests made BEFORE the student's own attempt / all help requests
 * Scaffold index   = help requests made AFTER an own attempt              / all help requests
 * (Both are null when the student made no help requests.)
 */
import { db } from './db.js';
import { HELP_TYPES } from './logger.js';
import { mean } from './stats.js';

const minutesBetween = (a, b) => (a && b ? Math.round(((new Date(b) - new Date(a)) / 60000) * 10) / 10 : null);

export function sessionMetrics(session, events = db().events.filter((e) => e.sessionId === session.id)) {
  const count = (type) => events.filter((e) => e.type === type).length;
  const help = events.filter((e) => HELP_TYPES.has(e.type));
  const attempted = help.filter((e) => e.data?.attemptedFirst === true).length;
  const reveals = events.filter((e) => e.type === 'socratic_reveal');
  const hints = events.filter((e) => e.type === 'socratic_hint');

  const pre = session.pre?.submittedAt ? session.pre.score : null;
  const post = session.post?.submittedAt ? session.post.score : null;
  const change = pre != null && post != null ? post - pre : null;

  return {
    preScore: pre,
    postScore: post,
    total: session.pre?.total ?? session.post?.total ?? null,
    scoreChange: change,
    changeLabel: change == null ? '' : change > 0 ? 'gain' : change < 0 ? 'drop' : 'no change',
    effortChange: session.effortPre != null && session.effortPost != null ? session.effortPost - session.effortPre : null,
    confidenceChange: session.confidencePre != null && session.confidencePost != null ? session.confidencePost - session.confidencePre : null,
    readingMinutes: minutesBetween(session.stageTimes?.reading, session.stageTimes?.posttest),
    // feature usage
    sentencesSplit: count('sentence_split'),
    wordsLookedUp: count('vocab_lookup'),
    arabicHints: count('arabic_hint'),
    wordsSaved: count('word_saved'),
    socraticQuestions: count('socratic_question'),
    socraticAttempts: count('socratic_attempt'),
    hintsUsed: hints.length,
    maxHintLevel: hints.reduce((m, e) => Math.max(m, e.data?.level || 0), 0),
    answersRevealed: reveals.length,
    attemptsBeforeReveal: reveals.length ? mean(reveals.map((e) => e.data?.attemptsBeforeReveal || 0)) : null,
    criticalResponses: count('critical_response'),
    guideCompares: count('study_guide_compare'),
    paragraphsSimplified: count('simplify_paragraph'),
    easySummaries: count('easy_summary'),
    hardWordsShown: count('hard_words_shown'),
    checkAiClicks: count('check_ai'),
    standardSummaries: count('standard_summary'),
    standardTranslations: count('standard_translate'),
    // indices
    helpRequests: help.length,
    helpAfterAttempt: attempted,
    helpBeforeAttempt: help.length - attempted,
    offloadingIndex: help.length ? +((help.length - attempted) / help.length).toFixed(3) : null,
    scaffoldIndex: help.length ? +(attempted / help.length).toFixed(3) : null,
  };
}
