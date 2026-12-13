/*
 * Words and data for the free 21-day challenge (/yoga/challenge). Level ids are the API's CHALLENGE_LEVELS
 * (apps/api/src/lib/yoga.ts); the quiz question ids and the order of each question's options are what the API
 * reads (`experience` and `time`), so do not reorder options. Copied in from the captured challenge content;
 * the storefront does not import from tooling/. No prices: the challenge is free.
 */

import type { YogaChallengeLevel } from "@store/storefront-kit";

export interface ChallengeLevelInfo {
  id: YogaChallengeLevel;
  name: string;
  /** Minutes a day, as text. */
  minutes: string;
  /** 1 (gentlest) to 4. */
  intensity: 1 | 2 | 3 | 4;
}

export const CHALLENGE_DAYS = 21;

export const challengeLevels: ChallengeLevelInfo[] = [
  { id: "seedling", name: "Seedling", minutes: "15–20 minutes", intensity: 1 },
  { id: "sapling", name: "Sapling", minutes: "20–30 minutes", intensity: 2 },
  { id: "warrior", name: "Warrior", minutes: "30–40 minutes", intensity: 3 },
  { id: "phoenix", name: "Phoenix", minutes: "40–60 minutes", intensity: 4 },
];

export const intensityLabels: Record<number, string> = { 1: "Gentle", 2: "Steady", 3: "Strong", 4: "Most demanding" };

export interface ChallengeQuestion {
  id: string;
  question: string;
  options: string[];
}

export const challengeQuiz: ChallengeQuestion[] = [
  { id: "concern", question: "What is your main health concern?", options: ["Back pain", "Knee pain", "Stress & anxiety", "Weight management", "Poor sleep", "Pregnancy support", "General fitness"] },
  { id: "duration", question: "How long have you had this concern?", options: ["Less than a month", "1–6 months", "6 months to 2 years", "More than 2 years"] },
  { id: "experience", question: "What is your yoga experience?", options: ["Complete beginner", "Tried a few classes", "Occasional practitioner", "Regular practitioner"] },
  { id: "time", question: "How much time can you commit daily?", options: ["15–20 mins", "20–30 mins", "30–45 mins", "45+ mins"] },
  { id: "goal", question: "Your main goal from this challenge?", options: ["Reduce pain", "Build a daily habit", "Lose weight", "Manage stress & emotions"] },
];

/** The talk for day N is `challengeTalks[N - 1]`. */
export const challengeTalks: string[] = [
  "Why yoga therapy is different from exercise yoga",
  "The nervous system — your body's command centre",
  "Breathwork: the quickest way to calm the body",
  "Pain vs. sensation — learning the difference",
  "How sleep rebuilds what stress breaks",
  "Fascia — the hidden tissue yoga works on",
  "Inflammation: the root cause of most pain",
  "The gut-brain connection and digestion yoga",
  "Stress hormones and how asana resets them",
  "Why consistency beats intensity every time",
  "The lymphatic system and detox poses",
  "Breathing through discomfort vs. pushing through pain",
  "Your spine — the river of life",
  "Why mornings are the best time to practice",
  "How emotions store in the body as tension",
  "Water, hydration and joint health",
  "The role of rest days in recovery",
  "Mind-body unity: how thoughts affect tissue",
  "Building your post-challenge practice",
  "Gratitude and the wisdom of the body",
  "Day 21: Looking back on your 21 days",
];

export const challengePoses: { sanskrit: string; english: string }[] = [
  { sanskrit: "Tadasana", english: "Mountain Pose" },
  { sanskrit: "Balasana", english: "Child's Pose" },
  { sanskrit: "Marjaryasana", english: "Cat-Cow Pose" },
  { sanskrit: "Bhujangasana", english: "Cobra Pose" },
  { sanskrit: "Savasana", english: "Corpse Pose" },
  { sanskrit: "Bitilasana", english: "Cow Pose" },
  { sanskrit: "Setu Bandhasana", english: "Bridge Pose" },
  { sanskrit: "Supta Matsyendra", english: "Supine Twist" },
  { sanskrit: "Virasana", english: "Hero Pose" },
  { sanskrit: "Dandasana", english: "Staff Pose" },
  { sanskrit: "Viparita Karani", english: "Legs-Up-The-Wall" },
  { sanskrit: "Anulom Vilom", english: "Alternate Nostril Breathing" },
  { sanskrit: "Janu Sirsasana", english: "Head-to-Knee Pose" },
];
export const challengePage = {
  eyebrow: "Free, no payment",
  title: "The 21-day yoga challenge",
  metaTitle: "Free 21-day yoga challenge",
  metaDescription:
    "A free 21-day yoga challenge with a short talk and a guided practice each day, at one of four levels. Check in once a day and see your 21 days at a glance.",
  intro:
    "One short talk and one guided practice a day for 21 days, at the level that suits you. It is free, and there is nothing to buy or send.",
  notAdvice: "General guidance, not medical advice.",
  pregnancy: "This challenge is a general practice and is not adapted for pregnancy. If you are pregnant, speak to your doctor first.",
  pregnancyLink: "See the women's health courses",
  pregnancyLinkHash: "category-womens-health",
  doctor: "Check with your doctor before starting if you are pregnant or have a medical condition, and stop if anything hurts.",
  levelsTitle: "Four levels",
  levelsIntro: "Each level is a different length and intensity of practice. You can pick one, or answer five questions to get a suggestion.",
  minutesLine: (minutes: string) => `${minutes} a day`,
  intensityLine: (n: number, label: string) => `Intensity ${n} of 4: ${label}`,
  howTitle: "How it works",
  how: [
    "Pick a level, or answer five questions to get a suggestion.",
    "Each day, watch the talk, follow the practice and note how you feel.",
    "Your calendar shows the 21 days. A day you miss is shown as not checked in. Just carry on the next day.",
  ],
  videoSoon: "Video coming soon",
};

export const challengeJoin = {
  signedOutTitle: "Join the challenge",
  signedOutBody: "Joining needs a free account, so your days are saved.",
  join: "Join the challenge",
  quizNotCarried: "Your quiz answers are not carried to sign-in. After you sign in, pick a level or take the quiz again.",
  signInToContinue: "Sign in to continue",
  loading: "Loading your challenge…",
  loadFailed: "We could not load your challenge. Please try again.",
  retry: "Try again",
  pickTitle: "Choose your level",
  pickHint: "Your 21 days start today.",
  recommended: "Suggested for you",
  start: "Start the 21 days",
  starting: "Starting…",
  startFailed: "We could not start the challenge. Please try again.",
  cancel: "Cancel",
};

export const challengeQuizCopy = {
  title: "Not sure which level?",
  intro: "Five questions, about a minute. Your answers are used only to suggest a level.",
  submit: "Suggest a level",
  submitting: "Working it out…",
  needAll: "Answer all five questions to get a suggestion.",
  failed: "We could not suggest a level just now. Please try again, or choose a level yourself.",
  result: (name: string) => `We suggest ${name}. You can choose a different level.`,
  progress: (n: number, total: number) => `${n} of ${total} answered`,
};

export const challengeParticipant = {
  title: "Your challenge",
  levelLine: (name: string) => `Level: ${name}`,
  startDay: (n: number) => `Start day ${n}`,
  finishedTitle: "You have reached the end of the 21 days.",
  finishedBody: "Thank you for showing up. You can start a new 21 days whenever you like.",
  calendarTitle: "Your 21 days",
  days: {
    completed: "completed",
    today: "today",
    skipped: "no check-in",
    upcoming: "coming up",
  } as Record<string, string>,
  dayLabel: (n: number, state: string) => `Day ${n}, ${state}`,
  legend: "Each day is described in words for screen readers, and shown by its look: a tick for completed, a ring for today, a dashed outline for no check-in.",
  restart: "Restart",
  restartTitle: "Restart the challenge?",
  restartBody:
    "Your current run will end and its history is kept. A new 21 days will start today, at the level you choose next.",
  restartConfirm: "End this run and choose a level",
  restartCancel: "Keep my current run",
};

export const challengeDay = {
  title: (n: number) => `Day ${n}`,
  back: "Back to the challenge",
  signIn: "Sign in to open your day.",
  notJoined: "You have not joined the challenge yet.",
  join: "Go to the challenge",
  loadFailed: "We could not load your day. Please try again.",
  past: "This day has passed",
  pastHint: "You can still read its talk and practice. Check-ins are only for today.",
  future: (n: number) => `Opens on day ${n}`,
  finished: "This challenge has finished. Start a new one from the challenge page.",
  steps: {
    talk: "1. Today's talk",
    practice: "2. Today's practice",
    track: "3. How are you today?",
    done: "4. Done",
  },
  practiceIntro: "Follow these poses at your own pace, using the beginner version of any pose that feels like too much.",
  poseLine: (sanskrit: string, english: string) => `${sanskrit} (${english})`,
  doneText: "That is today finished. See you tomorrow.",
};

export const challengeTracker = {
  moodLegend: "Mood",
  energyLegend: "Energy",
  scale: {
    mood: ["Very low", "Low", "Okay", "Good", "Very good"],
    energy: ["Very low", "Low", "Okay", "High", "Very high"],
  },
  water: "Water (glasses)",
  waterUnit: "glasses, 0 to 20",
  sleep: "Sleep last night (hours)",
  sleepUnit: "hours, 0 to 24",
  diet: "What did you eat today? (optional)",
  dietHint: "Up to 500 characters.",
  save: "Save today's check-in",
  update: "Update today's check-in",
  saving: "Saving…",
  saved: (n: number) => `Day ${n} saved`,
  savedAs: (n: number) => `Saved as day ${n}`,
  goToDay: (n: number) => `Go to day ${n}`,
  alreadyDone: "You have checked in today. You can send an update, which replaces the earlier check-in.",
  needAll: "Choose a mood and an energy level, and enter water and sleep.",
  errors: {
    invalid: "Some of your answers are out of range. Please check them and try again.",
    finished: "This challenge has finished, so a check-in cannot be saved.",
    no_challenge: "You do not have a challenge running.",
    generic: "We could not save your check-in. Please try again.",
  },
};
