/**
 * Default C1 sample passage (original text) with parallel pre/post tests.
 *
 * Each test has 10 multiple-choice items following the team study's blueprint
 * (shared/instruments.js TEST_BLUEPRINT): Q1 vocab, Q2 main claim, Q3 vocab,
 * Q4 pronoun, Q5 vocab, Q6 noun phrase, Q7 detail, Q8 vocab, Q9 inference, Q10 gist.
 *
 * Item i in the post-test has the same TYPE as item i in the pre-test but asks
 * about a different part of the text, to reduce the repeated-test effect
 * (a limit noted in the study, section 3.7).
 */
export const SAMPLE_ID = 'sample-algorithmic-bias';
/** Bump when the sample tests change, so unused stored copies are upgraded. */
export const SAMPLE_VERSION = 3;

/** Move an item's correct option to position `pos` (keeps distractor order otherwise). */
function answerAt(item, pos) {
  const options = item.options.filter((_, i) => i !== item.answer);
  options.splice(pos, 0, item.options[item.answer]);
  return { ...item, options, answer: pos };
}
// Irregular answer positions (no A-B-C-D pattern to exploit).
const PRE_POSITIONS = [1, 0, 2, 2, 3, 1, 0, 0, 1, 3];
const POST_POSITIONS = [2, 0, 3, 1, 1, 3, 0, 2, 3, 0];
const place = (items, positions, phase) => items.map((item, i) => ({ ...answerAt(item, positions[i]), id: `${phase}-${i + 1}` }));

export const samplePassage = {
  id: SAMPLE_ID,
  version: SAMPLE_VERSION,
  title: 'Who Answers for the Algorithm? Bias and Accountability in Automated Decisions',
  level: 'C1',
  text: `Algorithms now make, or at least shape, decisions that were once reserved for human judgement: who is shortlisted for a job, who is offered a loan, and which neighbourhoods receive additional police patrols. Their appeal is easy to understand. A system that processes thousands of applications in seconds, never tires and never openly expresses prejudice appears to promise a fairness that human decision-makers, with their moods and private loyalties, have rarely achieved.

Yet this promise rests on a questionable assumption, namely that the data from which such systems learn is itself neutral. In practice, historical records reflect the inequalities of the societies that produced them. A hiring model trained on a decade of successful employees at a firm that seldom promoted women will tend to treat the characteristics of those employees as signs of merit, and it may consequently downgrade applicants whose CVs mention a women's sports club or a career break. The model has not been instructed to discriminate; it has simply learned, with considerable efficiency, the patterns it was shown.

Defenders of automated decision-making often respond that bias of this kind is a technical problem awaiting a technical solution. If the data are skewed, they argue, engineers can rebalance them, remove sensitive variables such as gender or ethnicity, and audit the outputs. Such measures are not worthless, but they tend to underestimate how deeply social categories are embedded in seemingly innocent information. A postcode, for instance, can stand in for ethnicity in a segregated city, so that deleting the sensitive variable merely hides the bias rather than removing it.

The more difficult question, therefore, concerns not accuracy but accountability. When a human loan officer rejects an application, the applicant can at least ask for reasons and, if those reasons prove unlawful, seek redress. When the rejection is produced by a proprietary model whose inner workings are protected as a trade secret, responsibility becomes diffuse: the developer blames the data, the bank blames the vendor, and the applicant is left with no one to answer. This diffusion is not an accidental by-product of complex technology; it is, to some extent, what makes automation attractive to institutions that would prefer not to explain themselves.

None of this implies that algorithms should be abandoned. It implies, rather, that their use must be accompanied by obligations that keep a human institution answerable for every outcome: the right to an explanation that an ordinary person can understand, independent audits whose results are made public, and a clear legal owner for each decision. An algorithm that cannot be questioned is not neutral; it is merely unaccountable, and unaccountable power, whether exercised by people or by machines, has seldom served the vulnerable well.`,
  tests: {
    // `answer` below = index of the correct option as written; place() moves it to an irregular position.
    pre: place([
      { type: 'vocab', stem: "In paragraph 4, the word 'diffuse' in \"responsibility becomes diffuse\" is closest in meaning to:",
        options: ['spread out, so that no one is clearly responsible', 'clearly defined', 'hidden on purpose', 'reduced to zero'], answer: 0 },
      { type: 'main_claim', stem: "What is the writer's main claim?",
        options: ['The central problem with algorithmic decisions is keeping someone accountable for them.', 'Algorithms are more accurate than humans and should replace them.', 'Bias in algorithms can be fully solved by removing sensitive variables.', 'Banks deliberately design algorithms to discriminate against applicants.'], answer: 0 },
      { type: 'vocab', stem: 'In paragraph 4, "seek redress" most nearly means:',
        options: ['try to get a wrong corrected or compensated', 'apply for the loan again', 'complain on social media', 'ask the bank for a new form'], answer: 0 },
      { type: 'pronoun', stem: 'In paragraph 2, what does "it" refer to in "it may consequently downgrade applicants"?',
        options: ['a hiring model', 'the firm', 'a decade', 'the data'], answer: 0 },
      { type: 'vocab', stem: "In paragraph 3, the word 'embedded' in \"social categories are embedded in seemingly innocent information\" is closest in meaning to:",
        options: ['fixed firmly inside', 'removed completely from', 'hidden on purpose by engineers', 'translated into numbers'], answer: 0 },
      { type: 'noun_phrase', stem: 'In paragraph 1, the noun phrase "a fairness that human decision-makers, with their moods and private loyalties, have rarely achieved" describes:',
        options: ['a kind of fairness that humans have seldom reached', 'decision-makers who are rarely fair to machines', 'the moods and loyalties of human decision-makers', 'the loyalty that algorithms show to people'], answer: 0 },
      { type: 'detail', stem: 'According to paragraph 3, why can deleting a variable such as ethnicity fail to remove bias?',
        options: ['Other information, such as a postcode, can indirectly represent it.', 'Engineers usually forget to delete it.', 'The law does not allow it to be deleted.', 'Algorithms cannot run without it.'], answer: 0 },
      { type: 'vocab', stem: "In paragraph 2, the word 'seldom' in \"a firm that seldom promoted women\" is closest in meaning to:",
        options: ['rarely', 'often', 'recently', 'always'], answer: 0 },
      { type: 'inference', stem: 'What can be inferred from the example of the hiring model in paragraph 2?',
        options: ['A system can produce unfair results even when nobody intended them.', 'The engineers intended to exclude women.', 'The firm promoted many women in the past.', 'Career breaks are always ignored by hiring models.'], answer: 0 },
      { type: 'gist', stem: 'Which statement best summarises the overall argument of the passage?',
        options: ['Algorithms reproduce social bias, technical fixes are not enough, so their use needs clear human accountability.', 'Algorithms are neutral, so worries about bias are exaggerated.', 'Because algorithms are biased, institutions should stop using them completely.', 'Trade secrets are the main cause of biased data.'], answer: 0 },
    ], PRE_POSITIONS, 'pre'),
    post: place([
      { type: 'vocab', stem: "In paragraph 3, the word 'skewed' in \"If the data are skewed\" is closest in meaning to:",
        options: ['unevenly balanced, in a way that favours some groups', 'deleted', 'carefully checked', 'very large'], answer: 0 },
      { type: 'main_claim', stem: "Which statement best expresses the writer's position?",
        options: ['Algorithms can be used only if a human institution stays answerable for their outcomes.', 'Algorithms should be abandoned because they are biased.', 'Technical audits of algorithms are worthless.', 'Human decision-makers are always fairer than machines.'], answer: 0 },
      { type: 'vocab', stem: "In paragraph 4, 'proprietary' in \"a proprietary model\" most nearly means:",
        options: ['privately owned by a company', 'freely available to the public', 'officially approved by the government', 'old-fashioned'], answer: 0 },
      { type: 'pronoun', stem: 'In paragraph 1, what does "Their" refer to in "Their appeal is easy to understand"?',
        options: ['algorithms', 'neighbourhoods', 'police patrols', 'human judgements'], answer: 0 },
      { type: 'vocab', stem: "In paragraph 3, 'underestimate' in \"they tend to underestimate how deeply social categories are embedded\" most nearly means:",
        options: ['think something is smaller or less serious than it really is', 'measure something exactly', 'explain something clearly', 'refuse to accept something'], answer: 0 },
      { type: 'noun_phrase', stem: 'In paragraph 4, the noun phrase "a proprietary model whose inner workings are protected as a trade secret" refers to:',
        options: ['a model whose internal processes are kept secret by its owner', 'a secret that the model has discovered', 'a model that the applicant owns', 'a model designed to protect trade'], answer: 0 },
      { type: 'detail', stem: 'According to paragraph 3, which measures do defenders of automated decision-making propose?',
        options: ['Rebalancing data, removing sensitive variables and auditing outputs.', 'Abandoning algorithms entirely.', 'Publishing trade secrets.', 'Hiring more human loan officers.'], answer: 0 },
      { type: 'vocab', stem: "In paragraph 5, 'answerable' in \"keep a human institution answerable for every outcome\" most nearly means:",
        options: ["responsible, and required to explain one's decisions", 'easy to contact by telephone', 'able to answer questions quickly', 'free from all rules'], answer: 0 },
      { type: 'inference', stem: 'Why does the writer say the diffusion of responsibility is "not an accidental by-product" (paragraph 4)?',
        options: ['To suggest that some institutions like automation partly because it helps them avoid explaining decisions.', 'To show that the technology is actually very simple.', 'To argue that developers are never responsible.', 'To prove that all banks break the law.'], answer: 0 },
      { type: 'gist', stem: 'What is the main purpose of the passage?',
        options: ['To argue that the key issue in algorithmic decisions is accountability, not only accuracy.', 'To explain how to build a fair hiring model.', 'To describe the history of loan applications.', 'To compare the moods of humans and machines.'], answer: 0 },
    ], POST_POSITIONS, 'post'),
  },
};
