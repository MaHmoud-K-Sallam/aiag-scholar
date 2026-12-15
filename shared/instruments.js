/**
 * Study instruments. Defined once so the PRE and POST wording is identical
 * (a requirement of the design: same mental-effort wording both times).
 */
// Wording follows the team's study (ELO-Uni-9 research paper, section 3.4).
export const CONFIDENCE_QUESTION = 'How confident are you in reading English textbooks without any translation tools?';
export const CONFIDENCE_LABELS = ['Not at all confident', 'Slightly confident', 'Moderately confident', 'Very confident', 'Extremely confident'];

export const EFFORT_QUESTION = 'How much mental effort did you invest in reading the text and answering the questions?';
export const EFFORT_LABELS = ['Very low effort', 'Low effort', 'Moderate effort', 'High effort', 'Very high effort'];

export const STRATEGIES = [
  { key: 'translating', label: 'Did you translate words into Arabic in your head?' },
  { key: 'breaking', label: 'Did you break long sentences into smaller parts?' },
  { key: 'rereading', label: 'Did you reread sentences?' },
  { key: 'guessing', label: 'Did you guess the meaning of words from context?' },
];

export const HELPFULNESS_QUESTION = 'How helpful was the tool with long sentences and hard words?';
export const HELPFULNESS_LABELS = ['Not helpful', 'Slightly helpful', 'Moderately helpful', 'Very helpful', 'Extremely helpful'];

export const MOST_HELPFUL_QUESTION = 'Which feature helped most?';

export const QUESTION_TYPES = {
  vocab: 'Word meaning',
  main_claim: 'Main claim',
  noun_phrase: 'Noun phrase',
  pronoun: 'Pronoun reference',
  detail: 'Detail',
  inference: 'Inference',
  gist: 'Overall argument / gist',
};

/**
 * Test blueprint used in the team's study (Table 2 / Table 5): 4 word-meaning items
 * and 6 others, in this order (Q1..Q10).
 */
export const TEST_BLUEPRINT = ['vocab', 'main_claim', 'vocab', 'pronoun', 'vocab', 'noun_phrase', 'detail', 'vocab', 'inference', 'gist'];

/** Study stages, in order. */
export const STAGES = ['confidence_pre', 'pretest', 'effort_pre', 'reading', 'posttest', 'survey', 'done'];
