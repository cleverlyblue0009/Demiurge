import { analyzeMessage, calculateResponseMatch, tokenize } from "./learning.js";

function trimSnippet(content, length = 86) {
  if (content.length <= length) {
    return content;
  }
  return `${content.slice(0, length - 1).trim()}…`;
}

function intersect(left, right) {
  const rightSet = new Set(right);
  return left.filter((value) => rightSet.has(value));
}

function toKeywordSet(text) {
  return new Set(tokenize(text).filter((token) => token.length > 3));
}

export function rankRelevantMemories(message, memories, limit = 4) {
  const incoming = analyzeMessage(message);
  const incomingKeywords = toKeywordSet(message);

  return memories
    .map((memory, index) => {
      const analysis = memory.analysis || analyzeMessage(memory.content);
      let score = 0;

      score += intersect(incoming.topics, analysis.topics || []).length * 4;
      score +=
        intersect(
          incoming.people.map((value) => value.toLowerCase()),
          (analysis.people || []).map((value) => value.toLowerCase())
        ).length * 5;
      score += intersect(incoming.values, analysis.values || []).length * 4;
      score += intersect(incoming.emotions, analysis.emotions || []).length * 3;

      const memoryKeywords = toKeywordSet(memory.content);
      const sharedKeywords = [...incomingKeywords].filter((keyword) => memoryKeywords.has(keyword));
      score += sharedKeywords.length * 2;
      score += Math.max(0, 4 - index);

      return {
        ...memory,
        analysis,
        score,
        sharedKeywords
      };
    })
    .filter((memory) => memory.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

function chooseEmotion(analysis, profile) {
  return analysis.emotions[0] || profile.dominantEmotions[0] || "reflective";
}

function primarySentence({ emotion, topic, person }) {
  switch (emotion) {
    case "anxious":
      return "When this kind of pressure shows up, I usually want the honest version before the easy one.";
    case "sad":
      return "When something lands this close, I get quieter and more careful with what I say.";
    case "amused":
      return "This is exactly the kind of thing that makes me grin before I answer.";
    case "affectionate":
      return person
        ? `I soften fast when ${person} comes into the picture.`
        : "I soften around this more than I pretend to.";
    case "frustrated":
      return "When something grinds against me like this, I get direct very quickly.";
    case "excited":
      return topic ? `This wakes me up. I lean toward ${topic} hard when it matters.` : "This wakes me up fast.";
    case "calm":
      return "I don't feel rushed by this. I want to say it cleanly.";
    default:
      return topic
        ? `I usually turn ${topic} over a few times before I let it settle into words.`
        : "I usually turn things over a few times before I let them settle into words.";
  }
}

function memorySentence(memory) {
  const excerpt = trimSnippet(memory.content);
  return `I can hear an earlier version of me in "${excerpt}".`;
}

function valuesSentence(value) {
  return `I keep circling back to ${value}, even when the wording changes.`;
}

function followUpQuestion({ emotion, topic, person }) {
  switch (emotion) {
    case "anxious":
      return "What part of this is pressing on you the hardest right now?";
    case "sad":
      return "What feels most fragile in this for you?";
    case "amused":
      return "What makes this funny to you underneath the chaos?";
    case "affectionate":
      return person
        ? `What do you want to protect most when it comes to ${person}?`
        : "What are you trying to protect here?";
    case "frustrated":
      return "What would feel like the cleanest truth to say out loud?";
    case "excited":
      return topic
        ? `What about ${topic} feels most alive to you right now?`
        : "What part of this feels most alive to you right now?";
    default:
      return "What feels most true when you strip the noise away?";
  }
}

function sentenceLimit(profile) {
  if (profile.style.averageLength === "brief") {
    return 2;
  }
  if (profile.style.averageLength === "expansive") {
    return 4;
  }
  return 3;
}

function stylizeResponse(text, profile, emotion) {
  let output = text.trim();

  const filler = profile.favoriteFillers[0];
  if (filler && profile.messageCount >= 5 && !output.toLowerCase().startsWith(`${filler},`)) {
    output = `${filler}, ${output.charAt(0).toLowerCase()}${output.slice(1)}`;
  }

  if (profile.style.ellipsisRate > 0.22 && emotion === "reflective") {
    output = output.replace(". ", "... ");
  }

  if (profile.style.lowercasePreference > 0.9) {
    output = output.toLowerCase();
  } else if (profile.style.lowercasePreference > 0.78) {
    output = output.replace(/\bI\b/g, "i");
  }

  if (
    profile.style.exclamationRate > 0.35 &&
    ["excited", "amused", "affectionate"].includes(emotion) &&
    !output.includes("!")
  ) {
    output = `${output}!`;
  }

  return output;
}

export function generateResponse({ message, profile, relevantMemories }) {
  const incoming = analyzeMessage(message);
  const emotion = chooseEmotion(incoming, profile);
  const topic = incoming.topics[0] || profile.recurringTopics[0] || "";
  const person =
    incoming.people[0] ||
    relevantMemories.flatMap((memory) => memory.analysis?.people || [])[0] ||
    profile.recurringPeople[0] ||
    "";
  const value = incoming.values[0] || profile.recurringValues[0] || "";

  const parts = [primarySentence({ emotion, topic, person })];

  if (relevantMemories[0]) {
    parts.push(memorySentence(relevantMemories[0]));
  }

  if (value) {
    parts.push(valuesSentence(value));
  }

  parts.push(followUpQuestion({ emotion, topic, person }));

  const limited = parts.slice(0, sentenceLimit(profile));
  const content = stylizeResponse(limited.join(" "), profile, emotion);
  const communicationMatchScore = calculateResponseMatch(profile, content);

  return {
    content,
    communicationMatchScore,
    usedMemories: relevantMemories.map((memory) => ({
      id: memory.id,
      title: memory.sessionTitle,
      detail: trimSnippet(memory.content, 72)
    }))
  };
}
