// Which skills a message uses. Code decides, so it's free and easy to test.
// Free check: node evals/skills-check.mjs
import { openProblem } from './courtesy.js';

// Cheap routing in code, no model call. Recovery always wins.
const ROUTES = [
  ['recovery', /\b(damaged|broken|late|never arrived|missing|refund|return|complain|wrong (item|size|order)|not happy|disappointed|danificad|devolu)/i],
  ['the-tasting', /\b(tasting|see it|show me (it|another)|love it|not quite|on a model|on me|in my (room|hand)|just not for me)\b/i],
  ['sizing', /\b(size|sizing|fit|fits|small|large|medium|xl|tall|short|loose|tight|relaxed|tamanho|talla|measure\w*|armpit|pit[- ]to[- ]pit|how (long|wide)|medidas?|largura|comprimento)\b/i],
  ['gifting', /\b(gift|present|birthday|for my (dad|father|mum|mom|mother|brother|sister|wife|husband|partner|friend|boss)|presente|prenda|regalo)\b/i],
  ['occasions', /\b(wedding|married|trip|travel|holiday|new home|housewarming|anniversary|christmas|event|party|casamento|viagem)\b/i],
  ['materials-and-care', /\b(made of|made from|who makes|material|cork|wash|care|clean|durab\w*|how long (will|does) it last|composition|cotton|leather|fabric|texture|see[- ]?through|sheer|opaque|transparent\w*|thin|thick|feel like|tecido|maker|where.*from|feito|lavar|cortiça)\b/i],
];

export function pickSkills({ message = '', event = '' }) {
  const picked = [];
  if (event === 'reaction') picked.push('the-tasting');
  for (const [name, re] of ROUTES) if (!picked.includes(name) && (re.test(message) || (name === 'recovery' && openProblem(message)))) picked.push(name);
  return picked.slice(0, 2);
}
