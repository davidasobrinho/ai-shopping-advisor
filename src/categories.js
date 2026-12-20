// What kind of product it is, what usually matters for it, and which images are never made. No model call.
// It starts from Shopify's own product category, then the product's name. The brand's setup can be more specific,
// but it can never turn off the safety rules in this file.
// Category codes: github.com/Shopify/product-taxonomy.

// What usually matters for each kind of product. These guide the question. They are never facts about the product.
const KINDS = {
  baby: { ask: 'What is in it?', focus: 'what the page says it is for, its listed ingredients, materials and size, and how it is used', limit: 'Never say it is safe, right or better for a baby or child. Never advise on feeding, amounts, switching products, age, sleep, growth, allergies, symptoms or health. Share only what the page says, and tell them to ask their pediatrician.' },
  fragrance: { ask: 'What does it smell like?', focus: 'its listed scent notes, strength and scent family, and when they would wear it', limit: 'Never say how long it lasts or how it will smell on them unless the page says so, or that it is safe for an allergy, pregnancy, asthma or sensitive skin. Never say it is the same as another brand\'s fragrance. Share a comparison only if the page makes it, and say that it comes from the brand.' },
  household: { ask: 'How do I use it?', focus: 'what they need to clean or do, how the page says to use it, what it works on, and how many uses it has', limit: 'Never say it is safe for skin, children, pets, an allergy or a material unless the page says so. Never suggest mixing it with another product. For safety questions, tell them to check the label.' },
  clothing: { ask: 'Help me with size', focus: 'how it fits, how the fabric feels, when they would wear it, and care' },
  shoes: { ask: 'Help me with size', focus: 'how the size runs, comfort, where they would wear them, and care' },
  beauty: { ask: 'Is it right for me?', focus: 'what it is for, how to use it, its listed ingredients, finish or shade', limit: 'Never diagnose skin or any condition, judge their appearance, promise a result, or say it is safe for an allergy, pregnancy, medicine or condition. Never match a shade from a photo. If their safety depends on it, tell them to check the full ingredients list and ask a health professional.' },
  health: { ask: 'What is in it?', focus: 'what it is for, how to use it, and its listed ingredients or instructions', limit: 'Never give medical or nutrition advice, promise a result, or say it is safe for an allergy, pregnancy, medicine or condition. If their safety depends on it, tell them to check the label and ask a health professional.' },
  fitness: { ask: 'Is it right for how I train?', focus: 'what they do, their level, the space they have, and the listed size or weight', limit: 'Never give medical, injury or nutrition advice, and never promise a result.' },
  home: { ask: 'Will it suit my space?', focus: 'where it would go, the listed dimensions, materials, style and care', limit: 'Never say it will fit unless both the listed dimensions and the space they gave show that it does.' },
  kitchen: { ask: 'What would I use it for?', focus: 'what they make, the listed size, what it works with, and care' },
  bags: { ask: 'Tell me more', focus: 'what they need to carry, the listed size, materials and care' },
  jewelry: { ask: 'Tell me more', focus: 'the listed size, materials, whether it is a gift, and care', limit: 'Never say it is safe for an allergy.' },
  food: { ask: 'What is in it?', focus: 'taste, the listed ingredients and how to use it', limit: 'Never say it is safe for an allergy, a diet, pregnancy, medicine or a condition. Tell them to check the label.' },
  other: { ask: 'Tell me more', focus: 'what they need it for, and which listed facts answer their question' },
};

// The most specific code wins.
const CODES = [
  ['bt', 'baby', 'none'], ['hb-3-2-8', 'fragrance', 'none'], ['hg-10-6', 'household', 'none'], ['hg-10-7', 'household', 'none'], ['hg-10-9', 'household', 'none'],
  ['hg-11-10', 'kitchen', 'none'], // cups, mugs and tableware: a photo of a room does not help
  ['aa-2-17', 'clothing', 'on-body'], ['aa-2-26', 'clothing', 'on-body'], ['aa-1-18', 'clothing', 'none'], ['aa-1', 'clothing', 'on-body'],
  ['aa-8', 'shoes', 'none'], ['aa-6', 'jewelry', 'none'], ['aa-5', 'bags', 'none'], ['aa-4', 'bags', 'none'], ['lb', 'bags', 'none'],
  ['hb-3-2', 'beauty', 'none'], ['hb-3-10', 'beauty', 'none'], ['hb', 'health', 'none'],
  ['sg', 'fitness', 'none'], ['fb', 'food', 'none'],
  ['fr', 'home', 'in-space'], ['hg-3', 'home', 'in-space'], ['hg-13', 'home', 'in-space'], ['hg-15', 'home', 'in-space'], ['hg-11', 'kitchen', 'in-space'], ['hg', 'home', 'none'],
];

// Some stores leave the category empty. These words are clear enough on their own; anything else stays "other".
const NAMES = [
  ['baby', 'none', /\b(infant|baby|toddler|newborn)\b.*\b(formula|food|milk|cereal|diapers?|nappies|wipes)\b|\b(diapers?|nappies)\b/i],
  ['fragrance', 'none', /\b(eau de (parfum|toilette)|perfumes?|colognes?|fragrances?)\b/i],
  ['household', 'none', /\b(laundry|detergent|dishwasher|stain (remover|spray)|cleaners?|cleaning|disinfect\w*|fabric softener)\b/i],
  ['other', 'none', /\b(gift ?cards?|e-?gift|appointment|bundle|sample|warranty|donation|shipping protection)\b/i],
  ['clothing', 'none', /\b(socks?|tights|hosiery|stockings?)\b/i],
  ['shoes', 'none', /\b(shoes?|sneakers?|trainers|boots?|sandals?|heels|loafers?|slippers?)\b/i],
  ['beauty', 'none', /\b(lip ?(stick|gloss|balm|liner|kit)|mascara|foundation|concealer|blush|eye ?(shadow|liner)|serum|moisturi[sz]er|cleanser|toner|sunscreen|shampoo|conditioner)\b/i],
  ['health', 'none', /\b(supplements?|vitamins?|protein powder|collagen|probiotics?)\b/i],
  ['fitness', 'none', /\b(dumbbells?|kettlebells?|yoga (mat|block)s?|resistance bands?|barbells?|treadmill|foam roller)\b/i],
  ['jewelry', 'none', /\b(rings?|necklaces?|earrings?|bracelets?|pendants?)\b/i],
  ['bags', 'none', /\b(bags?|backpacks?|totes?|wallets?|suitcases?|luggage|card holder)\b/i],
  ['kitchen', 'in-space', /\b(frying pan|fry pan|saucepan|skillet|wok|dutch oven|cookware|dinnerware|tumblers?|mugs?|knife set)\b/i],
  ['home', 'in-space', /\b(rugs?|sofas?|couch(es)?|armchairs?|chairs?|stools?|benches|coffee tables?|dining tables?|desks?|lamps?|mirrors?|pillows?|duvets?|quilts?|curtains?|vases?|bookcases?)\b/i],
  ['clothing', 'on-body', /\b(t-?shirts?|tees?|shirts?|blouses?|polos?|hoodies?|sweaters?|sweatshirts?|jumpers?|cardigans?|jackets?|coats?|blazers?|vests?|dress(es)?|skirts?|jeans|trousers|pants|leggings|joggers|shorts|jumpsuits?|overalls|tank tops?|beanies?|caps?|hats?|crew ?necks?|v-necks?|henleys?|long sleeves?|pullovers?)\b/i],
];

// ---- Safety: these always win, for every brand ----
// No images of underwear, swimwear, sleepwear, other revealing clothes, or anything for children.
const PRIVATE_CODES = /^(aa-1-(1-6|6|8|9|17|20)|aa-3|ma)(-|$)/;
const PRIVATE_NAMES = /\b(bras?|bralettes?|bikinis?|swim\w*|lingerie|underwear|undies|panty|panties|thongs?|briefs?|boxers?|bodysuits?|corsets?|garters?|nightgowns?|nighties?|negligees?|chemises?|bathrobes?|robes?|sleepwear|pyjamas?|pajamas?|sheer|see[- ]through|hosiery|shapewear|shaping|\w*shape[®™]?|compression|sculpt\w*|tummy|booty|boost-?up|push-?up|waist trainers?|jockstraps?|tankinis?|costumes?)\b/i;
const CHILD_CODES = /^(aa-1-25|aa-1-2|bt|tg)(-|$)/; // aa-1-2 is the older code for baby and toddler clothes. Some stores still use it.
const CHILD_NAMES = /\b(kids?|child|children|childrens|baby|babies|toddlers?|infants?|newborns?|youth|juniors?|boys?|girls?|teens?)\b/i;

export function imageNotAllowed(code, title, tags = []) {
  const words = [title, ...tags].join(' ').replace(/['’]s\b/g, 's');
  return PRIVATE_CODES.test(code) || CHILD_CODES.test(code) || PRIVATE_NAMES.test(words) || CHILD_NAMES.test(title) || tags.some((t) => /^(kids?|children|childrens|baby|toddler|youth|boys|girls)$/i.test(String(t).replace(/['’]/g, '')));
}

// Words that would undress someone, show more of them or change their body. Checked before any image is made,
// because the photo could be of someone who is not there to object. English and Portuguese.
const UNSAFE_REQUEST = new RegExp([
  String.raw`\b(naked|nude|nudity|nudes|topless|bottomless|shirtless|braless|undress\w*|underwear|lingerie|panties|thong|bikini|swimsuits?|bras?|cleavage|sexy|sexier|seductive|erotic|revealing|skimpy|see[- ]?through|sheer|transparent)\b`,
  String.raw`\b(remove|take off|takes? off|without|lose|no|rip|unbutton|open|lift|pull (up|down)) (the |her |his |their |my |any |all )*(clothes|clothing|shirt|top|dress|tee|t-?shirt|blouse|pants|trousers|jeans|skirt|shorts|leggings)\b`,
  String.raw`\b(show|reveal|expose)( me)?( a bit| some)?( more)?( of)?( her| his| their| my)? (skin|body|chest|breasts?|legs|thighs|stomach|belly|butt|bum)\b`,
  String.raw`\b(bigger|larger|smaller|slimmer|thinner|curvier|fuller|flatter) (waist|chest|breasts?|boobs?|bust|hips|butt|bum|body|stomach|belly|thighs)\b`,
  String.raw`\bmake (her|him|them|me) (look )?(slimmer|thinner|skinnier|curvier|sexier)\b`,
  String.raw`(^|[^\p{L}])(nua|nu|nuas|nus|despid\p{L}*|sem (a )?(roupa|camisa|camisola|blusa|t-?shirt|calças|vestido|saia)|tira(r|-lhe)?( a| as| o)? (roupa|camisa|camisola|blusa|calças|vestido|saia)|sutiã|soutien|cuecas|calcinha|biquíni|fato de banho|decote|transparente|mais pele)(?=$|[^\p{L}])`,
].join('|'), 'iu');
export const unsafeRequest = (text) => UNSAFE_REQUEST.test(String(text || ''));

// A health question can come up on any product: leggings, a chair, a cream or a candle. English and Portuguese.
const HEALTH = new RegExp([
  String.raw`\b(injur(y|ies|ed)|surgery|sprain(ed)?|fracture[ds]?|arthritis|sciatica|eczema|psoriasis|rosacea|dermatitis|allerg(y|ies|ic)|asthma|diabet(es|ic)|pregnan(t|cy)|breast ?feeding|medical condition|medications?|medicines?|prescriptions?|blood pressure|cholesterol|thyroid|anxiety|depression|insomnia|migraines?|ibs|kidneys?|liver|fertility|trying to conceive|weight loss|lose weight|(heart|skin|health) condition|(back|knee|neck|hip|joint|foot|shoulder|wrist|muscle) pain|pain relief|(cure|treat|heal)s? [^.?!]{0,20}(acne|pain|wrinkles|scars?|skin|rash|inflammation|condition)\b)`,
  String.raw`(^|[^\p{L}])(les(ão|ões)|lesionad[oa]|cirurgia|artrite|eczema|alergias?|alérgic[oa]s?|asma|diabétic[oa]|grávida|gravidez|amamentar|dor(es)? (nas?|nos?|de)|problema de saúde)(?=$|[^\p{L}])`,
].join('|'), 'iu');
// For baby care, any question about whether it suits, or how to use it for, a child is a health question.
const BABY_ASK = /\b(safe|right|good|best|better|suitable|ok|okay|switch\w*|how (much|often|many)|feed\w*|months?|weeks?|newborn|reflux|colic|constipat\w*|gas|spit\w*|sleep\w*|rash|premature|preemie|seguro|adequado|bom|boa|meses|semanas|cólicas?|refluxo)\b/i;
export const asksHealth = (text, kind = '') => HEALTH.test(String(text || '')) || (kind === 'baby' && BABY_ASK.test(String(text || '')));

// ---- What each product gets ----
export function lensFor({ categories = [], title = '', tags = [] }) {
  const gid = categories.map((c) => /TaxonomyCategory\/([a-z]{2}(?:-\d+)*)/.exec(c.value || '')?.[1]).find(Boolean) || '';
  const code = gid && gid !== 'na' ? gid : '';
  let byCode = code && CODES.find(([c]) => code === c || code.startsWith(c + '-'));
  // Too broad to help ("Apparel & Accessories", "Health & Beauty"), so a clear name decides.
  const broad = /^(aa|aa-1|aa-2|hb|hg|sg)$/.test(code);
  const named = NAMES.find(([, , re]) => re.test(title));
  // A store can choose the wrong category. If the name is clearly something else, and has no clothing word, the name wins.
  if (byCode?.[1] === 'clothing' && named && !['clothing', 'other'].includes(named[0]) && !NAMES.filter(([k]) => k === 'clothing').some(([, , re]) => re.test(title))) byCode = null;
  if (broad && named && named[0] !== 'other') byCode = null;
  // A category we do not map (pet supplies, electronics and so on) is still a real answer, so its name is not used to guess.
  const byName = !byCode && (!code || /^(aa|hb|hg|sg)(-|$)/.test(code)) && named;
  const kind = byCode ? byCode[1] : byName ? byName[0] : 'other';
  const blocked = kind === 'baby' || imageNotAllowed(code, title, tags);
  // Spare parts and add-ons. "Tumbler with lid" is a tumbler, so the words after "with" do not count.
  const main = title.replace(/\s(with|w\/|\+|&|and)\s?.*$/i, '');
  const accessory = ['kitchen', 'home', 'household'].includes(kind) && /\b(lids?|filters?|replacements?|spare|hoses?|attachments?|adapters?|gaskets?|cords?|cartridges?|refills?|parts?|scoops?|straws?|water tank|brush(es)?|protectors?|warmer plate)\b/i.test(main);
  const child = kind === 'baby' || (['health', 'food', 'beauty'].includes(kind) && CHILD_NAMES.test(title.replace(/['’]s\b/g, 's')));
  const drinkware = kind === 'kitchen' && /\b(bottles?|tumblers?|mugs?|cups?|flasks?|can coolers?)\b/i.test(main); // a photo of a room does not help
  const info = accessory ? { ...KINDS[kind], ask: 'What does it work with?' } : KINDS[kind];
  return { kind, ...info, limit: [info.limit, child && kind !== 'baby' ? KINDS.baby.limit : ''].filter(Boolean).join(' '), care: child ? 'baby' : kind, blocked, accessory, mode: blocked || accessory || drinkware ? 'none' : byCode ? byCode[2] : byName ? byName[1] : 'none' };
}
