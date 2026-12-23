// Is a problem with this store still open, or is the shopper complaining about packaging? A small model answers, and only when code is about to grant a courtesy.
// The word lists in courtesy.js stay first: when they find a problem, no model is asked.
// Code still decides. If the check fails or its answer can't be read, it counts as open: no discount.
// Free checks: node evals/problem-check-check.mjs.
import { generateJson } from './gemini.js';

export const PROBLEM_SYSTEM = `You read a shopper's messages to an online store and answer two questions about this store.

1. open: is there an open problem with this store?

An open problem means something went wrong with an order, payment, delivery, return or exchange with THIS store, and the shopper has not said it is solved. Count it even when it is said casually, as a joke, in another language, or in an earlier message, and even when the shopper has moved on to another topic.
A request to return or exchange something they have is an open problem, because the team has to act.
The store team not answering is also an open problem: the shopper says they wrote, called or asked before and got no reply, or had to chase the team more than once. The team owes them an answer.

Not an open problem:
- a question before buying, including about returns, delivery or care
- a problem the shopper says was solved, or a return that is finished
- damaged packaging, when the shopper does not say the product itself was damaged
- a problem with another shop
- not liking a product, or being unhappy with this chat or with the website, when there is no order involved and nobody on the team owes them a reply

2. packaging: does the shopper complain that packaging from this store (a box or a parcel) arrived damaged or badly packed, without saying the product itself was damaged? A packaging complaint is not an open problem.

Answer in JSON: {"open": true or false, "packaging": true or false}`;

export function problemPrompt(message, history = []) {
  const earlier = history.filter((h) => h.role === 'shopper').map((h) => h.text).slice(-6);
  return `${earlier.length ? `Earlier shopper messages in this visit:\n${earlier.map((t) => `- ${t}`).join('\n')}\n\n` : ''}Latest shopper message: ${message || ''}`;
}

// Reads the model's answer. Anything that isn't a clear false counts as open, or as a packaging complaint.
export const readOpen = (data) => !(data && data.open === false);
export const readPackaging = (data) => !(data && data.packaging === false);

export async function problemCheck(env, message, history, ask = generateJson) {
  const model = env.FAST_MODEL || 'gemini-3.5-flash-lite';
  try {
    const r = await ask(env, model, { system: PROBLEM_SYSTEM, parts: [{ text: problemPrompt(message, history) }], temperature: 0, think: 'minimal' }); // Flash Lite rejects no thinking at all
    return { open: readOpen(r.data), packaging: readPackaging(r.data), packaging_said: r.data?.packaging === true, model, ms: r.ms, tokens: r.tokens, input_tokens: r.input };
  } catch (e) {
    return { open: true, packaging: true, model, error: e.code || 'model_error' };
  }
}
