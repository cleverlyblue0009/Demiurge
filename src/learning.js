const STOP_WORDS = new Set([
  "a",
  "about",
  "after",
  "all",
  "am",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "because",
  "been",
  "before",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "here",
  "hers",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "like",
  "me",
  "more",
  "most",
  "my",
  "no",
  "not",
  "of",
  "on",
  "or",
  "our",
  "out",
  "really",
  "so",
  "some",
  "that",
  "the",
  "their",
  "them",
  "there",
  "they",
  "this",
  "to",
  "too",
  "up",
  "us",
  "very",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your"
]);

const EMOTION_LEXICON = {
  anxious: ["anxious", "overwhelmed", "panic", "worried", "spiral", "tense", "nervous", "scared"],
  sad: ["sad", "hurt", "lonely", "empty", "grief", "miss", "cry", "heartbroken"],
  amused: ["lol", "lmao", "haha", "funny", "hilarious", "crack", "laugh"],
  affectionate: ["love", "adore", "care", "cherish", "soft", "warm", "dear", "miss them"],
  reflective: ["think", "wonder", "maybe", "honestly", "feel", "realize", "seems", "guess"],
  frustrated: ["annoyed", "angry", "mad", "irritated", "frustrated", "tired", "drained", "fed up"],
  excited: ["excited", "thrilled", "obsessed", "can't wait", "alive", "energized", "hype"],
  calm: ["peace", "steady", "calm", "grounded", "softly", "gentle", "quiet"]
};

const VALUE_LEXICON = {
  honesty: ["honest", "truth", "real", "genuine", "clear", "authentic"],
  loyalty: ["loyal", "stay", "stick", "there for", "faithful", "trust"],
  growth: ["grow", "healing", "better", "improve", "learn", "becoming"],
  independence: ["free", "independent", "space", "autonomy", "my own", "alone"],
  creativity: ["create", "art", "write", "music", "design", "build", "make"],
  care: ["care", "kind", "gentle", "protect", "safe", "comfort"],
  ambition: ["work", "dream", "goal", "future", "build", "push", "win"],
  curiosity: ["curious", "wonder", "why", "explore", "question", "understand"]
};

const RELATIONSHIP_WORDS = [
  "mom",
  "mother",
  "dad",
  "father",
  "sister",
  "brother",
  "friend",
  "friends",
  "bestie",
  "partner",
  "boyfriend",
  "girlfriend",
  "wife",
  "husband",
  "manager",
  "boss",
  "teacher",
  "team",
  "therapist",
  "family",
  "cousin"
];

const FILLER_WORDS = [
  "honestly",
  "literally",
  "actually",
  "maybe",
  "lowkey",
  "highkey",
  "truly",
  "genuinely",
  "seriously",
  "frankly"
];

const PROPER_NOUN_BLACKLIST = new Set([
  "The",
  "This",
  "That",
  "Today",
  "Tomorrow",
  "Yesterday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
]);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function uniq(values) {
  return [...new Set(values.filter(Boolean))];
}

function frequencySort(map, limit = 5) {
  return [...map.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([label, score]) => ({ label, score }));
}

function countValues(items) {
  const counts = new Map();

  for (const item of items) {
    counts.set(item, (counts.get(item) || 0) + 1);
  }

  return counts;
}

function hasCue(haystack, cue) {
  return haystack.includes(` ${cue} `) || haystack.includes(`${cue} `) || haystack.includes(` ${cue}`);
}

export function tokenize(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) || []).filter(Boolean);
}

function topNgrams(tokens, size, limit) {
  const counts = new Map();

  for (let index = 0; index <= tokens.length - size; index += 1) {
    const slice = tokens.slice(index, index + size);
    if (slice.every((token) => STOP_WORDS.has(token))) {
      continue;
    }
    if (slice.some((token) => token.length < 3)) {
      continue;
    }
    const phrase = slice.join(" ");
    counts.set(phrase, (counts.get(phrase) || 0) + 1);
  }

  return frequencySort(counts, limit).map((entry) => entry.label);
}

function scoreLexicon(text, lexicon, fallbackLabel) {
  const padded = ` ${text.toLowerCase()} `;
  const scores = [];

  for (const [label, cues] of Object.entries(lexicon)) {
    let score = 0;
    for (const cue of cues) {
      if (hasCue(padded, cue)) {
        score += cue.includes(" ") ? 2 : 1;
      }
    }
    if (score > 0) {
      scores.push({ label, score });
    }
  }

  if (!scores.length && fallbackLabel) {
    scores.push({ label: fallbackLabel, score: 1 });
  }

  return scores.sort((left, right) => right.score - left.score);
}

function extractPeople(text) {
  const lowered = text.toLowerCase();
  const relational = RELATIONSHIP_WORDS.filter((word) => lowered.includes(word));
  const properNouns =
    text.match(/\b[A-Z][a-z]{2,}\b/g)?.filter((word) => !PROPER_NOUN_BLACKLIST.has(word)) || [];

  return uniq([...relational, ...properNouns]).slice(0, 6);
}

function extractTopics(tokens) {
  const topicCounts = new Map();

  for (const token of tokens) {
    if (STOP_WORDS.has(token) || token.length < 4) {
      continue;
    }
    topicCounts.set(token, (topicCounts.get(token) || 0) + 1);
  }

  return frequencySort(topicCounts, 5).map((entry) => entry.label);
}

function extractPhrases(tokens) {
  return uniq([...topNgrams(tokens, 2, 4), ...topNgrams(tokens, 3, 4)]).slice(0, 5);
}

function average(values) {
  if (!values.length) {
    return 0;
  }
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function describeLength(wordCount) {
  if (wordCount <= 10) {
    return "brief";
  }
  if (wordCount <= 28) {
    return "balanced";
  }
  return "expansive";
}

function extractStyle(text, tokens) {
  const letters = text.match(/[A-Za-z]/g) || [];
  const lowercase = text.match(/[a-z]/g) || [];
  const emojiMatches = text.match(/\p{Extended_Pictographic}/gu) || [];
  const questionCount = (text.match(/\?/g) || []).length;
  const exclamationCount = (text.match(/!/g) || []).length;
  const ellipsisCount = (text.match(/\.\.\./g) || []).length;
  const sentences = text.split(/[.!?]+/).filter((sentence) => sentence.trim().length > 0);
  const fillers = FILLER_WORDS.filter((word) => text.toLowerCase().includes(word));
  const opener = tokens.slice(0, 3).join(" ");
  const closer = tokens.slice(-3).join(" ");

  return {
    wordCount: tokens.length,
    lengthStyle: describeLength(tokens.length),
    lowercaseRatio: letters.length ? lowercase.length / letters.length : 0,
    questionCount,
    exclamationCount,
    ellipsisCount,
    emojiCount: emojiMatches.length,
    sentenceCount: sentences.length,
    averageSentenceLength: sentences.length ? tokens.length / sentences.length : tokens.length,
    fillers,
    opener,
    closer
  };
}

export function analyzeMessage(content) {
  const tokens = tokenize(content);
  const emotions = scoreLexicon(content, EMOTION_LEXICON, tokens.length > 16 ? "reflective" : "curious");
  const values = scoreLexicon(content, VALUE_LEXICON);
  const people = extractPeople(content);
  const topics = extractTopics(tokens);
  const phrases = extractPhrases(tokens);
  const style = extractStyle(content, tokens);
  const signalList = [
    ...emotions.map((emotion) => ({
      type: "emotion",
      value: emotion.label,
      weight: emotion.score
    })),
    ...values.map((value) => ({
      type: "value",
      value: value.label,
      weight: value.score
    })),
    ...people.map((person) => ({
      type: "person",
      value: person.toLowerCase(),
      weight: 1
    })),
    ...topics.map((topic, index) => ({
      type: "topic",
      value: topic,
      weight: Math.max(1, 3 - index)
    })),
    ...phrases.map((phrase, index) => ({
      type: "phrase",
      value: phrase,
      weight: Math.max(1, 3 - index)
    }))
  ];

  return {
    emotions: emotions.map((entry) => entry.label),
    emotionScores: emotions,
    values: values.map((entry) => entry.label),
    people,
    topics,
    phrases,
    style,
    signalList
  };
}

function stageFromCount(messageCount) {
  if (messageCount === 0) {
    return {
      key: "spark",
      label: "Spark",
      statusLine: "I'm listening...",
      substatusLine: "A blank self, waiting for your first memory."
    };
  }
  if (messageCount < 4) {
    return {
      key: "echo",
      label: "Echo",
      statusLine: "I'm learning your edges...",
      substatusLine: "A few rhythms are starting to repeat."
    };
  }
  if (messageCount < 10) {
    return {
      key: "memory",
      label: "Memory",
      statusLine: "I'm remembering what matters...",
      substatusLine: "Topics, people, and values are beginning to hold."
    };
  }
  if (messageCount < 22) {
    return {
      key: "resonance",
      label: "Resonance",
      statusLine: "I'm starting to sound like you...",
      substatusLine: "Your humor, pressure points, and voice patterns are surfacing."
    };
  }
  return {
    key: "mirror",
    label: "Mirror",
    statusLine: "I'm carrying your voice forward...",
    substatusLine: "The reflection is becoming steadier and more complete."
  };
}

function describeVoice(styleProfile) {
  const casing = styleProfile.lowercasePreference > 0.82 ? "mostly lowercase" : "mixed-case";
  const energy = styleProfile.exclamationRate > 0.3 ? "animated" : "measured";
  const curiosity = styleProfile.questionRate > 0.25 ? "question-led" : "statement-led";
  return `${casing}, ${energy}, and ${curiosity}`;
}

function buildSnippets(profile) {
  const snippets = [];

  snippets.push({
    title: "Voice Shape",
    detail: describeVoice(profile.style)
  });

  snippets.push({
    title: "Keeps Returning To",
    detail: profile.recurringTopics.length
      ? profile.recurringTopics.slice(0, 3).join(", ")
      : "No recurring topics yet."
  });

  snippets.push({
    title: "People In Orbit",
    detail: profile.recurringPeople.length
      ? profile.recurringPeople.slice(0, 3).join(", ")
      : "No strong relationship patterns yet."
  });

  snippets.push({
    title: "Core Values",
    detail: profile.recurringValues.length
      ? profile.recurringValues.slice(0, 3).join(", ")
      : "Still discovering what matters most."
  });

  return snippets;
}

function buildHighlights(profile) {
  const highlights = [];

  if (profile.recurringTopics.length) {
    highlights.push(`Common themes: ${profile.recurringTopics.slice(0, 3).join(", ")}.`);
  }
  if (profile.recurringPeople.length) {
    highlights.push(`Most mentioned people: ${profile.recurringPeople.slice(0, 3).join(", ")}.`);
  }
  if (profile.dominantEmotions.length) {
    highlights.push(`Emotional center: ${profile.dominantEmotions.slice(0, 3).join(", ")}.`);
  }
  if (profile.favoritePhrases.length) {
    highlights.push(`Recurring phrases: ${profile.favoritePhrases.slice(0, 2).join(" / ")}.`);
  }

  return highlights.slice(0, 4);
}

export function calculateResponseMatch(profile, response) {
  const analysis = analyzeMessage(response);
  let score = 35;

  if (analysis.style.lengthStyle === profile.style.averageLength) {
    score += 15;
  }
  if (Math.abs(analysis.style.lowercaseRatio - profile.style.lowercasePreference) <= 0.25) {
    score += 15;
  }
  if ((analysis.style.questionCount > 0) === (profile.style.questionRate > 0.25)) {
    score += 10;
  }
  if ((analysis.style.exclamationCount > 0) === (profile.style.exclamationRate > 0.25)) {
    score += 10;
  }
  if (analysis.values.some((value) => profile.recurringValues.includes(value))) {
    score += 10;
  }
  if (analysis.topics.some((topic) => profile.recurringTopics.includes(topic))) {
    score += 10;
  }
  if (analysis.phrases.some((phrase) => profile.favoritePhrases.includes(phrase))) {
    score += 5;
  }

  return clamp(Math.round(score), 0, 99);
}

export function emptyProfile(conversationCount = 1) {
  const stage = stageFromCount(0);
  return {
    messageCount: 0,
    conversationCount,
    glowLevel: 6,
    growthRate: 0,
    communicationMatchScore: 8,
    patternCount: 0,
    stage: stage.key,
    stageLabel: stage.label,
    statusLine: stage.statusLine,
    substatusLine: stage.substatusLine,
    dominantEmotions: [],
    recurringTopics: [],
    recurringPeople: [],
    recurringValues: [],
    favoritePhrases: [],
    favoriteFillers: [],
    snippets: buildSnippets({
      style: {
        lowercasePreference: 0,
        exclamationRate: 0,
        questionRate: 0
      },
      recurringTopics: [],
      recurringPeople: [],
      recurringValues: []
    }),
    patternHighlights: [],
    style: {
      averageLength: "balanced",
      lowercasePreference: 0,
      questionRate: 0,
      exclamationRate: 0,
      ellipsisRate: 0,
      emojiRate: 0,
      favoriteOpener: "",
      favoriteCloser: ""
    }
  };
}

export function buildLearningProfile(messages, conversationCount = 1) {
  if (!messages.length) {
    return emptyProfile(conversationCount);
  }

  const analyses = messages.map((message) => message.analysis || analyzeMessage(message.content));
  const topicCounts = countValues(analyses.flatMap((analysis) => analysis.topics));
  const peopleCounts = countValues(analyses.flatMap((analysis) => analysis.people.map((person) => person.toLowerCase())));
  const valueCounts = countValues(analyses.flatMap((analysis) => analysis.values));
  const emotionCounts = countValues(analyses.flatMap((analysis) => analysis.emotions));
  const phraseCounts = countValues(analyses.flatMap((analysis) => analysis.phrases));
  const fillerCounts = countValues(analyses.flatMap((analysis) => analysis.style.fillers));
  const openerCounts = countValues(
    analyses.map((analysis) => analysis.style.opener).filter((opener) => opener && opener.length > 2)
  );
  const closerCounts = countValues(
    analyses.map((analysis) => analysis.style.closer).filter((closer) => closer && closer.length > 2)
  );

  const lowercasePreference = average(analyses.map((analysis) => analysis.style.lowercaseRatio));
  const questionRate = average(analyses.map((analysis) => (analysis.style.questionCount > 0 ? 1 : 0)));
  const exclamationRate = average(analyses.map((analysis) => (analysis.style.exclamationCount > 0 ? 1 : 0)));
  const ellipsisRate = average(analyses.map((analysis) => (analysis.style.ellipsisCount > 0 ? 1 : 0)));
  const emojiRate = average(analyses.map((analysis) => (analysis.style.emojiCount > 0 ? 1 : 0)));
  const averageWordCount = average(analyses.map((analysis) => analysis.style.wordCount));

  const recurringTopics = frequencySort(topicCounts, 6).map((entry) => entry.label);
  const recurringPeople = frequencySort(peopleCounts, 6).map((entry) => entry.label);
  const recurringValues = frequencySort(valueCounts, 6).map((entry) => entry.label);
  const dominantEmotions = frequencySort(emotionCounts, 6).map((entry) => entry.label);
  const favoritePhrases = frequencySort(phraseCounts, 6).map((entry) => entry.label);
  const favoriteFillers = frequencySort(fillerCounts, 4).map((entry) => entry.label);
  const favoriteOpener = frequencySort(openerCounts, 1)[0]?.label || "";
  const favoriteCloser = frequencySort(closerCounts, 1)[0]?.label || "";
  const patternCount =
    recurringTopics.length +
    recurringPeople.length +
    recurringValues.length +
    dominantEmotions.length +
    favoritePhrases.length;
  const glowLevel = clamp(
    Math.round(messages.length * 6 + recurringTopics.length * 5 + recurringPeople.length * 4 + recurringValues.length * 5),
    6,
    100
  );
  const growthRate = clamp(
    Math.round((patternCount / Math.max(1, messages.length)) * 18 + Math.min(messages.length, 10) * 2),
    0,
    100
  );
  const communicationMatchScore = clamp(
    Math.round(
      18 +
        Math.min(messages.length, 25) * 2 +
        recurringValues.length * 4 +
        recurringPeople.length * 3 +
        (lowercasePreference > 0.75 ? 8 : 0)
    ),
    0,
    96
  );

  const stage = stageFromCount(messages.length);
  const styleProfile = {
    averageLength: describeLength(averageWordCount),
    lowercasePreference: Number(lowercasePreference.toFixed(2)),
    questionRate: Number(questionRate.toFixed(2)),
    exclamationRate: Number(exclamationRate.toFixed(2)),
    ellipsisRate: Number(ellipsisRate.toFixed(2)),
    emojiRate: Number(emojiRate.toFixed(2)),
    favoriteOpener,
    favoriteCloser
  };

  const profile = {
    messageCount: messages.length,
    conversationCount,
    glowLevel,
    growthRate,
    communicationMatchScore,
    patternCount,
    stage: stage.key,
    stageLabel: stage.label,
    statusLine: stage.statusLine,
    substatusLine: stage.substatusLine,
    dominantEmotions,
    recurringTopics,
    recurringPeople,
    recurringValues,
    favoritePhrases,
    favoriteFillers,
    style: styleProfile
  };

  return {
    ...profile,
    snippets: buildSnippets(profile),
    patternHighlights: buildHighlights(profile)
  };
}
