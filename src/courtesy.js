// When a brand's discount can be offered. Code decides, so the AI can't.
// Free check: node evals/skills-check.mjs

const ASKS_FOR_DEAL = /\b(discount|promo|coupon|code|cheaper|deal|sale|price|expensive|desconto|descuento)\b/i;
const SECOND_TRY = /\b((last|previous|other) (one|piece|order)[^.]*(didn'?t|did not) (work|fit)|sent (it|one) back|returned (it|one)|exchange)\b/i;

// Clear signs of a problem that isn't solved yet. A general question about returns isn't one, and neither is a finished return.
const THING = '(?:order|parcel|package|delivery|refund|replacement)';
const ARRIVED_BAD = '[^.?!]{0,15}\\b(?:turned up|arrived|came|showed up|got here)\\b[^.?!]{0,20}\\b(?:crushed|ruined|wrecked|smashed|soaked|wet|dented|open|opened|in a state|a mess|looking like)\\b';
const OPEN_PROBLEM = [
  `\\b(?:where(?:'s| is)|no sign of|waiting for|chasing) (?:my|our) (?:\\w+ )?${THING}\\b`,
  `\\b(?:my|our) (?:\\w+ )?${THING}\\b[^.?!]{0,30}\\b(?:late|delayed|lost|missing)\\b`,
  `\\b(?:my|our|the) (?:\\w+ )?${THING}\\b[^.?!]{0,25}\\b(?:hasn't|has not|didn't|did not|never|isn't|is not|still not)\\b[^.?!]{0,12}\\b(?:come|arrived?|here|received|delivered|shipped|turned up|been)\\b`,
  `\\b(?:haven't|have not|didn't|did not|never)\\b[^.?!]{0,12}\\b(?:received?|got|get)\\b[^.?!]{0,10}\\b(?:my|our|the) (?:\\w+ )?${THING}\\b`,
  '\\bnever (?:arrived|came|turned up)\\b',
  '\\b(?:arrived|came|it is|it\'s|was|is) (?:\\w+ )?(?:damaged|broken|faulty|defective|ripped|torn)\\b|\\bdanificad',
  `\\b(?:order|refund|replacement|it)\\b${ARRIVED_BAD}`,
  '\\b(?:stitching|seam|zip|strap|lining|print|cork)\\b[^.?!]{0,20}\\b(?:came|fell|has come|is coming|is falling) (?:undone|apart|off|loose)\\b',
  '\\b(?:sent me|i got|i received|received|delivered) (?:\\w+ ){0,2}wrong (?:size|item|order|colou?r|product|one)\\b',
  "\\b(?:want|need|have|like|trying|going) to (?:return|exchange) (?:it|this|that|them|one|my|the)\\b",
  "\\b(?:want|need|have|like|trying|going) to (?:send|give) (?:it|this|that|them|one)(?: \\w+)? back\\b",
].map((x) => new RegExp(x, 'i'));

// Damaged packaging, when the product isn't said to be damaged: not an open problem, but no discount in that visit.
const PACKAGING = [
  `\\b(?:parcel|package|box|packaging|delivery)\\b${ARRIVED_BAD}`,
  '\\b(?:state|condition) of the (?:box|parcel|package|packaging)\\b',
  '\\b(?:parcel|package|box|packaging)\\b[^.?!]{0,25}\\blooked like\\b',
  '\\bwhoever packed\\b',
].map((x) => new RegExp(x, 'i'));
export const packagingComplaint = (text) => { const t = String(text || '').replace(/[’‘]/g, "'"); return PACKAGING.some((re) => re.test(t)); };

export const openProblem = (text) => { const t = String(text || '').replace(/[’‘]/g, "'"); return OPEN_PROBLEM.some((re) => re.test(t)); };

// Finds a discount offer in a reply. "100% organic cotton" isn't an offer, and neither is "I can't offer a discount".
// The advisor and the evals both use this rule.
const PERCENT_OFF = '\\d+\\s?(?:%|percent)(?:\\s+|-)?(?:off|discount|less|reduction)';
const OFFER = new RegExp(`\\b(?:${PERCENT_OFF}|(?:save|saving|knock)\\b[^.?!]{0,15}\\d+\\s?(?:%|percent)|discount(?:s|ed)?|promos?|coupons?|off (?:this|it|your))(?![a-z])`, 'i');
const DENIED = new RegExp(`\\b(?:no|not|never|cannot|unable|don't|doesn't|can't|won't|isn't|aren't)\\b[^.,;?!]{0,30}\\b(?:${PERCENT_OFF}|discounts?|promos?|coupons?)(?![a-z])`, 'gi');
export const offersDiscount = (text) => OFFER.test(String(text || '').replace(/[’‘]/g, "'").replace(DENIED, ''));
// Removes the sentences that make an offer, and keeps the rest of the reply.
export const removeDiscounts = (say) => (String(say || '').match(/[^.!?]+[.!?]*\s*/g) || []).filter((s) => !offersDiscount(s)).join('').trim();

// The brand sets the rules. A courtesy needs a real Shopify code, or the advisor would promise something that can't be used.
export function courtesyFor(brand, skills, input, memory) {
  const c = brand.profile.courtesy;
  if (!c?.enabled || !c.code || !c.code_ready || memory.courtesy_used) return null;
  const msg = input.message || '';
  if (ASKS_FOR_DEAL.test(msg)) return null;
  // Never while a problem is open, even if the shopper mentioned it earlier in this visit. The team comes first.
  const visit = [msg, ...(input.history || []).filter((h) => h.role === 'shopper').map((h) => h.text)];
  if (visit.some(openProblem)) return null;
  // A complaint about packaging isn't an open problem, but a discount right after it would feel wrong.
  if (visit.some(packagingComplaint)) return null;
  let moment = null;
  // A finished return ("the last one didn't fit, I sent it back") is a second try, not an open problem.
  if (SECOND_TRY.test(msg)) moment = 'second_try';
  else if (skills.includes('recovery')) return null;
  else if (skills.includes('occasions')) moment = 'occasion';
  if (!moment || !c.moments?.[moment]) return null;
  return { moment, reason: c.moments[moment], percent: c.max_percent, code: c.code || null };
}
