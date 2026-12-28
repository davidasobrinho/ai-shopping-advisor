// Which skills a message needs: a small model chooses, instead of word lists.
// Code keeps two rules: an open problem always gets recovery, alone, and a Tasting reaction always gets the-tasting.
// If the model fails or answers something unreadable, the word lists in skill-routes.js decide, as before.
// Free checks: node evals/skill-choice-check.mjs.
import { generateJson } from './gemini.js';
import { pickSkills } from './skill-routes.js';

// The skills and when to use them. Kept in step with each skill's own description (the free check compares them).
export const SKILL_GUIDE = {
  recovery: 'How to handle a problem: a damaged item, a late order, a return, a complaint. Use whenever the shopper is unhappy or something went wrong.',
  sizing: 'How to help a shopper choose a size with one question and a clear starting point. Use for any question about size, fit, length or which size to buy.',
  gifting: 'How to help a shopper choose a gift, including an unclear budget. Use when the shopper is buying for someone else.',
  occasions: 'How to help when the purchase is for a moment: a wedding, a trip, a new home, a celebration. Use when the shopper mentions an event, a date or a place.',
  'materials-and-care': 'How to answer questions about materials, composition, makers, care and durability. Use for any question about what something is made of, how it is made or how to look after it.',
  'the-tasting': 'How to offer, run and follow up a Tasting: showing a product on the shopper, in their hand or in their space. Use when the doubt is about how something looks, and after every Tasting reaction.',
};
export const SKILL_NAMES = Object.keys(SKILL_GUIDE);

export const SKILL_SYSTEM = `You choose which guides an AI shopping advisor should read before it answers a shopper. The shopper may write in any language.

The guides:
${SKILL_NAMES.map((k) => `- ${k}: ${SKILL_GUIDE[k]}`).join('\n')}

Choose the guides the latest message needs: none, one or two. Earlier messages only give context. Choose none for small talk, prices, shipping or discount codes. A complaint only about packaging from an earlier order, when the product itself is fine, does not need recovery: help with what they want now. Choose two only when the message clearly needs both, and put the more important one first.

Answer in JSON: {"skills": [names, in order]}`;

export function skillPrompt(message, history = []) {
  const earlier = history.filter((h) => h.role === 'shopper').map((h) => h.text).slice(-4);
  return `${earlier.length ? `Earlier shopper messages:\n${earlier.map((t) => `- ${t}`).join('\n')}\n\n` : ''}Latest shopper message: ${message || ''}`;
}

// Reads the model's answer: known names only, no repeats, at most two. Anything else is unreadable.
export function readSkills(data) {
  if (!data || !Array.isArray(data.skills)) return null;
  const out = [];
  for (const s of data.skills) if (SKILL_NAMES.includes(s) && !out.includes(s)) out.push(s);
  if (out.length !== data.skills.length) return null;
  return out.slice(0, 2);
}

// The rules code keeps, whatever the model chose.
export function withRules(skills, { problem = false, event = '' } = {}) {
  let out = [...skills];
  if (event === 'reaction' && !out.includes('the-tasting')) out = ['the-tasting', ...out];
  if (problem) return ['recovery']; // an open problem comes first, and alone
  return out.slice(0, 2);
}

export async function chooseSkills(env, { message, history = [], event = '', problem = false }, ask = generateJson) {
  const model = env.FAST_MODEL || 'gemini-3.5-flash-lite';
  try {
    const r = await ask(env, model, { system: SKILL_SYSTEM, parts: [{ text: skillPrompt(message, history) }], temperature: 0, think: 'minimal' });
    const picked = readSkills(r.data);
    if (!picked) throw Object.assign(new Error('unreadable'), { code: 'unreadable' });
    return { skills: withRules(picked, { problem, event }), by: 'model', model, ms: r.ms, tokens: r.tokens, input_tokens: r.input };
  } catch (e) {
    return { skills: withRules(pickSkills({ message, event }), { problem, event }), by: 'word lists', model, error: e.code || 'model_error' };
  }
}
