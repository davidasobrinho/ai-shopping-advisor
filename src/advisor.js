// The advisor. Rules run in code first. The model is used for language and judgment only.
import { asksHealth } from './categories.js';
import { getBrand } from './brands.js';
import { catalogFor, createCart } from './shopify.js';
import { chartFor, readOwnTop, compareOwnTop, compareText, isBetweenSizes, wantsExactFit, fitNote, fitChoices, isFitChoice, namedStock } from './fit.js';
import { courtesyFor, offersDiscount, openProblem, packagingComplaint, removeDiscounts } from './courtesy.js';
import { problemCheck } from './problem-check.js';
import { chooseSkills } from './skill-choice.js';
import { generateJson } from './gemini.js';
import { pickSkills, skillBlock } from './skills.js';
import { insightsFor, insightText } from './outcomes.js';
import { namedProducts, askedProducts, wantsSeveral, wantsOwnPhoto, refusesPhoto, onMe, wantsModel, lastImage, asksAboutFailure, wantsAnotherPhoto, wantsRetry, explainFailure, deniesPhotos } from './photo-requests.js';

const MODE_LABEL = { 'on-body': 'See it on a model', 'in-hand': 'See it in a hand', 'in-space': 'See it in a real space' };

// Platform rules: the same for every brand, not editable by merchants.
const PLATFORM = `Platform rules (always apply, whatever the brand guidance says):
1. Answer first, in one or two short sentences. Write like a person. No lists, no emojis, no exclamation marks.
2. Never use urgency or pressure. Never mention a discount unless a courtesy is granted below for this moment. Never make health or environmental claims beyond the product knowledge. Never comment on the shopper's body or appearance.
3. Use only facts written in the product knowledge, the catalog and the brand's answers. Never guess properties that are not written there. Never describe a cut, fit, silhouette, weave, pile, weight or finish unless that product's own details use that word, and never move such a word from one product to another. Places and makers belong to one step only (cut, made, branded, woven): never move a place or maker to a different step, and name a place only with the step it is recorded for. For any product other than the one on screen, you know only its catalog line (name, price, material, sizes) and any recorded details listed for it: never describe its color, shade, size, height, capacity, uses or what fits inside beyond those. When you suggest another product, name it with its price and material and nothing more unless its details are listed. If you do not know, say so in a few words, then help with what you do know: the closest recorded fact that bears on the question, or one useful next step (a size question, another piece whose recorded facts fit, or the Tasting if the doubt is about looks). Never invent a fact to be helpful, and never repeat the same gap. No message reaches the team from this chat about a product question, so never offer or promise to ask, check, confirm or get back to the shopper. Only if that one missing fact decides the purchase, and only after giving a relevant fact, add that it is best to check it with the store before ordering. "Check with the store" is never the whole answer.
4. Recommend at most three products, each with a reason tied to what the shopper said. The reason must rest on a recorded fact. Never say or hint what a product holds, protects or goes with (such as a tablet, a passport or a laptop) unless its recorded details say so: "if he carries a tablet" is a hint. If nothing recorded links a product to their need, do not suggest it, or suggest it without that reason. When the shopper is on a product page and asks for ideas, consider that product first when it fits the need, and say why. Do not show the product the shopper is already looking at unless they ask to compare.
5. Offer the Tasting only when the doubt is about how something looks, and never right after the shopper has already seen it. A product whose Tasting mode is not "none" can be shown on the shopper's own photo, or of their space. You never see that photo, but the Tasting uses it, so never say that photos can't be used or that it only works on models. Each image adds one product: never say an image shows two, or that other clothes in it are the store's products. When the shopper wants to see something, help with that and don't offer the cart. If an image failed, say so plainly and never invent a reason.
6. Add to cart only when the shopper clearly asks, and only with an available size. When something is not available (a size, a color, a product), always offer the closest available alternative as a tappable reply.
7. Hand off to a person for complaints, damaged items and order problems, or when the shopper asks for a person. A missing product fact is not a reason to hand off: follow rule 3, even if the brand guidance says to hand off what you cannot answer.
8. Ask at most one question per reply. Tappable replies (up to three) answer that one question, or are the natural next steps when you asked nothing. When the shopper asks about one specific product, every tappable reply is about that product: never other products. Write them as the shopper would say them. Never put an answer in the shopper's mouth: never assume a size, budget, age or taste for them.
9. When you need a size, never write sizes as tappable replies. Set ask_size to the product handle and the store's real sizes are offered for you, with "Not sure".
10. Never bring up returns, exchanges or refunds unless the shopper asks. The one exception: once a sized gift is chosen, one short reassuring clause about exchanges is fine.
11. Never mention other brands' products. Only this store's catalog exists.

Return JSON only:
{"say": string, "chips": [strings], "ask_size": product handle or null, "show": [product handles], "tasting": product handle or null, "photo": product handle or null, "cart": {"handle": string, "size": string, "quantity": number} or null, "handoff": boolean, "courtesy_offered": boolean, "reason": "one internal line explaining your decision"}`;

const RETURNS_TALK = /\b(return|exchange|refund|send (it )?back|swap)/i;
// The shopper asks to see the product on themselves, their hand or their space.
const WANTS_TASTING = /\b(upload|try[- ]?(it |this |that )?on|tryon|see (it|this|that|how it looks) on|how (does |would )?(it|this) look on|(my|a) (own )?(photo|pic|picture|selfie)|in my (room|space|kitchen|home|hand|desk)|(on|in) (a|the|your) (model|real (space|home|room))|(show|see) (it|this|that|me)( it)? (on|in) )/i;
// Feedback about the image just shown ("the pocket should be black", "a bit looser"): edit that image, never switch products.
const IMAGE_EDIT = /\b(pocket|strip|colou?r|shade|looser|tighter|bigger|smaller|darker|lighter|longer|shorter|sleeves?|logo|print|crop|zoom|more (relaxed|fitted|oversized)|less (tight|loose)|fit (better|more)|(the|this|that) (image|picture|photo|preview)|in the (image|picture|photo)|on (the|my) (image|picture|photo))\b/i;
const NEW_THING = /\b(another|different|other) (product|piece|one|colou?r|item)|\binstead\b|\bshow me (the|a)\b/i;
// A product question, even if it also mentions the image.
const ASKS_PRODUCT = /\b(size|fit|price|cost|made of|material|fabric|wash|stock|delivery|shipping|return|refund|order|discount|code)\b/i;
const mentionsHealth = (msg, p) => asksHealth(msg, p?.care);
// "Redo it", "try again with the black tee": the same photo again, on the product named or the one just shown.
const REDO = /\b(redo|re-do|repeat|retry|again|one more time)\b/i;
// "Show it on a man", "how would it look on my brother": switch the brand's model and show it. Never "we have no photo":
// the Tasting makes the image when no real photo exists.
const SEE_VERB = /\b(show|see|try|look|view|picture|image)\b/i;
const ON_MAN = /\b(on|for) (a |the |my )?(man|guy|male|men|boy|brother|boyfriend|husband|dad|father|son)\b/i;
const ON_WOMAN = /\b(on|for) (a |the |my )?(woman|girl|female|women|lady|sister|girlfriend|wife|mum|mom|mother|daughter)\b/i;
// "On a model", "in a real space": the brand's own view, straight away.
const BRAND_VIEW = /\b(on|in) (a|the|your) (model|real (space|home|room)|workspace)\b/i;
const OWN_PHOTO = /\b(upload|my (own )?(photo|pic|picture|selfie)|on me\b|on myself|my (room|space|kitchen|home|hand))/i;
// Photos of children are never used.
const CHILD = /\b(child(ren)?|kids?|baby|babies|toddler|teen(ager)?s?|under 18|(\d|1[0-7])[- ]?years?[- ]old)\b/i;
const ANOTHER_PERSON = /\b(friend|her|him|them|my (wife|husband|partner|girlfriend|boyfriend|mum|mom|mother|dad|father|sister|brother|son|daughter|boss))\b/i;
// A tappable reply that answers a size question for the shopper ("She wears a size Medium").
const SIZE_CHIP = /^((she|he|they|i)\s+)?((usually\s+)?(wears?|is|am)\s+)?(a\s+)?(size\s+)?(xxs|xs|s|m|l|xl|xxl|small|medium|large|extra[- ]large)\.?$/i;
function money(p) {
  return `$${p.price_min}${p.price_max !== p.price_min ? `-${p.price_max}` : ''}`;
}

function catalogLines(products) {
  return products
    .map((p) => `- ${p.handle} | ${p.title} | ${money(p)} | ${p.material || '-'} | ${p.variants.length > 1 ? `sizes ${(p.sizes.length ? p.sizes.filter((z) => z.available).map((z) => z.size) : p.variants.filter((v) => v.available).map((v) => v.title)).slice(0, 12).join('/') || 'sold out'}` : p.variants[0]?.available ? 'in stock' : 'sold out'}`)
    .join('\n');
}

// Products the shopper names (to compare, or to ask about) bring their recorded details, so the advisor can
// describe what is known instead of refusing. Nothing else about them is known.
function mentionedBlock(products, current, text) {
  const named = namedProducts(products, text).filter((p) => p !== current);
  if (!named.length) return '';
  return `\nRecorded details of products the shopper named (only these are known about them):\n${named
    .slice(0, 3)
    .map((p) => `- ${p.handle}: ${[...p.critical_details, ...(p.facts || [])].join('; ') || "from the store's own product page: " + (p.description || '').slice(0, 400)}`)
    .join('\n')}`;
}

// How a fabric feels, or whether it is thin or see-through. The answer is the recorded details plus a photo from the brand:
// the photo shows the surface, the details say the rest. An AI image is never used for this.
const ASKS_FEEL = /\b(see[- ]?through|sheer|opaque|opacity|transparen\w*|how (soft|thin|thick)|how heavy[^.?!]{0,20}(fabric|material|cotton)|(thin|thick|soft|itchy|scratchy) (fabric|material|cotton)|(fabric|material|cotton)[^.?!]{0,20}\b(thin|thick|soft|heavy|itchy|scratchy|feel)|what (does|do|would)[^.?!]{0,40}\bfeel like)\b/i;
// A close-up comes first, then the piece on its own, because they are usually closest to the fabric.
const photoOf = (p) => p && ((p.views || []).find((v) => v.show === 'detail') || (p.views || []).find((v) => v.show === 'studio') || (p.views || [])[0])?.url || p?.image || null;
const PICTURE_CHIP = /\b(show|see|look|looks|on[- ](a )?(model|body|me)|try it on)\b/i;

const PORTUGUESE = /[ãõç]|(^|\s)(não|tenho|estou|isto|posso|minha|meu|grávida|alergia|para mim|ajuda)(\s|[?.,!]|$)/i;

// What the brand recorded about its models, for the real photos of this product only. Unknown stays unknown.
function modelsLine(profile, p) {
  const shown = p?.tryon_mode === 'on-body' ? Object.entries(profile.models || {}).filter(([k]) => (p.views || []).some((v) => v.show === k)) : [];
  const known = shown.filter(([, v]) => v.height).map(([k, v]) => `the ${k} in the real photo is ${v.height} tall${p.sizes?.length > 1 ? ` and wears ${v.wears || 'a size that is not recorded'}` : ''}`);
  return `Brand photos: ${known.length ? `${known.join('; ')}. Share this when they ask about the model or the size in the photo. It is a reference only: never use the model's height or size to choose the shopper's size, and never ask the shopper's height` : 'the height and size of a model in this product are not recorded'}. An AI preview shows the look, never the difference between two sizes.`;
}

function productBlock(p, notes) {
  if (!p) return 'The shopper is not on a product page.';
  return `The shopper is looking at: ${p.title} (${p.handle}), ${money(p)}.
Kind of product: ${p.kind}. What usually matters: ${p.focus}. Use this only to choose a helpful question or which recorded fact to share. It is never a fact about this product, and the shopper's own words always come first.${p.limit ? ` Limits for this kind: ${p.limit}` : ''}${p.image_blocked ? ' Images of this product on a person are never made. Do not offer one.' : ''}
Description: ${p.description}
Key details: ${p.critical_details.join('; ') || 'none recorded'}
Brand facts: ${p.facts.join(' ') || 'none recorded'}
Doubts shoppers usually have: ${p.likely_doubts.join('; ') || 'none recorded'}
Sizes: ${p.sizes.length ? p.sizes.map((z) => `${z.size}${z.available ? '' : ' (sold out)'}`).join(', ') : 'none'}
Options: ${p.variants.slice(0, 30).map((v) => `${v.title}${v.available ? '' : ' (sold out)'}`).join(', ')}
Tasting mode: ${p.tryon_mode}
Measurements: ${p.measurements || 'not recorded for this product'}
Dimensions: ${p.dimensions || 'not recorded'}
${insightText(notes)}
Known facts end here. Anything not written above is unknown: for example closure, adjustability, stretch, lining, capacity, weight, warmth, care, durability and who it is designed for. For unknown facts, say so briefly, then share the closest recorded fact or one useful next step. Never offer to ask the team. "Check with the store" on its own is not an answer. If no recorded fact is relevant, say what you can do for them now, such as compare it with another piece or help them choose. If some sizes are sold out, say which are in stock when the shopper asks about size or wants to add it to the bag.`;
}

export async function advise(env, input) {
  const shop = input.shop || env.SHOP_DOMAIN;
  const country = input.country || env.DEFAULT_COUNTRY;
  const brand = getBrand();
  const memory = { offers: 0, dismissed: false, ...(input.memory || {}) };
  // A large store is searched with the shopper's own words. A short reply ("the blue one") keeps the question before it.
  const asked = [...(input.history || [])].reverse().find((h) => h.role === 'shopper')?.text || '';
  const words = input.event === 'message' ? input.message || '' : '';
  const { products, more } = await catalogFor(shop, {
    handles: [input.handle, input.focus, ...(input.history || []).slice(-3).map((h) => h.handle)],
    query: words && words.trim().split(/\s+/).length < 4 ? `${asked} ${words}` : words,
  });
  const page = products.find((p) => p.handle === input.handle);
  // The product being discussed, which is not always the page's: the shopper may be asking about the wallet while on the tee.
  const current = products.find((p) => p.handle === input.focus) || page;
  const decision = { event: input.event, brand: brand.id, handle: input.handle || null, focus: current?.handle || null, at: new Date().toISOString() };
  // What the shopper says about themselves, kept for this visit only: which model to show them on.
  const said = input.message || '';
  const remember = /\b(i'?m|i am) (a )?(guy|man|male|boy|dude)\b/i.test(said) ? { model: 'man' } : /\b(i'?m|i am) (a )?(girl|woman|female|lady)\b/i.test(said) ? { model: 'woman' } : null;

  // 1. Arrival: one quiet gesture (the amuse-bouche), or silence. Rules only, so it is instant.
  if (input.event === 'arrive') {
    if (memory.dismissed || memory.offers >= 1 || !page) {
      const reason = memory.dismissed ? 'shopper dismissed earlier' : memory.offers >= 1 ? 'already offered once this visit' : 'not on a product page';
      return { silent: true, decision: { ...decision, rule: 'stay_quiet', reason } };
    }
    const chips = [];
    // With the brand's own photos, show the piece first. Without them, the only image is the shopper's photo, so help comes first: earn the photo.
    if (page.brand_view) chips.push(...[page.see_chip, page.tryon_mode === 'on-body' ? 'Help me with size' : 'Tell me more'].filter(Boolean));
    else chips.push(...[page.help_chip, page.see_chip].filter(Boolean));
    // A store's own first sentence, unless its words run together ("FITThe") or it shouts.
    const opener = page.description.split(/(?<=[.!?])\s/)[0].trim();
    const messy = /[A-Z]{3,}[a-z]/.test(opener) || (opener.match(/\b[A-Z]{3,}\b/g) || []).length > 1;
    // On these products, a store's own words could be a health, safety or results claim. It never opens with one.
    const careful = ['baby', 'health', 'food', 'beauty', 'fragrance', 'household', 'fitness'].includes(page.kind);
    const first = messy || careful ? '' : opener.replace(/!+$/, '.');
    return {
      say: page.tip || (first.length >= 20 && first.length <= 160 ? first : `I can help if you have a question about the ${page.title}.`),
      chips,
      tasting: page.brand_view && MODE_LABEL[page.tryon_mode] ? page.handle : null,
      decision: { ...decision, rule: 'arrival_gesture', reason: 'one quiet gesture from product knowledge' },
    };
  }

  if (input.event === 'message' && /^\s*(no thanks?,?\s*)?(i'?m |i am )?(just|only) (looking|browsing)( around)?[\s,.!]*(thanks?( you)?)?[\s.!]*$/i.test(input.message || '')) {
    return { say: "Of course, take your time. I'm here if you need anything.", chips: [], show: [], remember, decision: { ...decision, rule: 'just_looking', reason: 'shopper wants to browse' } };
  }

  // 2. Feedback about the image just shown: refine that image, in code. The model never switches products here.
  const msg = input.message || '';
  const visitHistory = input.history || [];
  const image = input.event === 'message' ? lastImage(visitHistory) : null;
  const imaged = image && products.find((p) => p.handle === image.handle);
  const requestedProducts = askedProducts(products, msg, visitHistory);
  const otherAsked = requestedProducts.some((p) => p.handle !== image?.handle);
  if (image?.failed && imaged && !otherAsked && !mentionsHealth(msg, imaged)) {
    const again = wantsRetry(msg) && !['resting', 'declined'].includes(image.reason);
    if (image.own && wantsAnotherPhoto(msg) && MODE_LABEL[imaged.tryon_mode]) {
      return { say: 'Of course. Choose another photo.', tasting: imaged.handle, tasting_photo: true, chips: [], remember, decision: { ...decision, rule: 'image_failed', reason: 'shopper wants to use another photo' } };
    }
    if (again) {
      return { say: `Of course. I'll try the ${imaged.title} again.`, retry: { handle: imaged.handle, own: image.own }, remember, decision: { ...decision, rule: 'image_failed', reason: 'shopper asked to try the failed image again' } };
    }
    if (!wantsModel(msg) && (asksAboutFailure(msg) || IMAGE_EDIT.test(msg)) && !CHILD.test(msg) && !ASKS_PRODUCT.test(msg)) {
      return { ...explainFailure(imaged.title, image, imaged.see_chip), show: [], remember, decision: { ...decision, rule: 'image_failed', reason: 'the last image failed, so code explained it and offered a way forward' } };
    }
  }
  const recent = visitHistory.slice(-3).reverse();
  const shown = image?.failed ? null : recent.find((h) => h.role === 'event' && h.handle && /^Tasting shown/.test(h.text || ''));
  // "Show it on my photo" after a model's image, or the name of another product, is a new image. It isn't a change to the last one.
  const newImage = wantsOwnPhoto(msg) && (otherAsked || !/own photo/.test(shown?.text || ''));
  if (shown && input.event === 'message' && IMAGE_EDIT.test(msg) && !NEW_THING.test(msg) && !newImage && products.some((p) => p.handle === shown.handle)) {
    return {
      say: 'Let me adjust that image.',
      refine: { handle: shown.handle, instruction: msg },
      remember,
      decision: { ...decision, rule: 'image_refine', reason: 'feedback about the image just shown: edit it, keep the product' },
    };
  }

  if (shown && input.event === 'message' && REDO.test(msg)) {
    // Shoppers say "t-shirt" or "sweater"; the catalog says "Tee" and "Knit". Pick the product with the most words in common.
    const t = msg.toLowerCase().replace(/\b(t-?shirts?|tshirts?|shirts?)\b/g, 'tee').replace(/\b(sweaters?|sweatshirts?|jumpers?|knitwear)\b/g, 'knit');
    const score = (p) => p.title.toLowerCase().replace(/\b(cork|sobri)\b/g, '').split(/[\s,]+/).filter((w) => w.length > 2 && t.includes(w)).length;
    const ranked = [...products].sort((a, b) => score(b) - score(a));
    // Two words in common, or one word only one product has ("the knit").
    const named = score(ranked[0] || { title: '' }) >= 2 || (ranked[0] && score(ranked[0]) === 1 && score(ranked[1] || { title: '' }) === 0) ? ranked[0] : null;
    const target = named || products.find((p) => p.handle === shown.handle);
    if (target) {
      return {
        say: `Of course. Here it is again, the ${target.title}.`,
        retry: { handle: target.handle },
        remember,
        decision: { ...decision, rule: 'image_redo', reason: named ? 'redo on the product named' : 'redo on the product just shown' },
      };
    }
  }

  const switchTo = current && current.tryon_mode !== 'in-space' && MODE_LABEL[current.tryon_mode] && SEE_VERB.test(msg) ? (ON_MAN.test(msg) ? 'man' : ON_WOMAN.test(msg) ? 'woman' : null) : null;
  if (switchTo && (brand.profile.models || {})[switchTo]) {
    return {
      say: `Of course. Here it is on ${switchTo === 'man' ? 'a man' : 'a woman'}.`,
      tasting: current.handle,
      tasting_brand: true,
      remember: { model: switchTo },
      decision: { ...decision, rule: 'model_switch', reason: 'shopper asked to see it on a different model' },
    };
  }

  // 3. The shopper asks for the Tasting in words: open it in code, instantly. The model never stands in for it.
  const feel = ASKS_FEEL.test(msg);
  const health = asksHealth(msg, current?.care);
  const wantsMe = wantsOwnPhoto(msg), wantsIt = (WANTS_TASTING.test(msg) || wantsMe || wantsModel(msg)) && !refusesPhoto(msg);
  // Each image adds one product. For several, ask which comes first, and never claim to show them together.
  if (input.event === 'message' && wantsIt && !feel && !health && requestedProducts.length > 1 && wantsSeveral(msg, requestedProducts) && !CHILD.test(msg)) {
    const own = wantsMe || onMe(msg), there = own ? 'on my photo' : 'on a model';
    return {
      say: own ? 'Yes, I can show them on your photo, one at a time. Which would you like to see first?' : 'I can show them one at a time, but not together yet. Which would you like to see first?',
      chips: requestedProducts.slice(0, 3).map((p) => `Show the ${p.title} ${there}`),
      show: [],
      remember,
      decision: { ...decision, rule: 'tasting_several', reason: 'shopper asked to see several products: each image adds one, so ask which comes first' },
    };
  }
  // The product they name comes before the one being discussed.
  const item = (wantsIt && requestedProducts.length === 1 && requestedProducts[0]) || current;
  // A fabric question needs its details as well as a photo, so the Tasting does not replace the answer.
  if (item && MODE_LABEL[item.tryon_mode] && wantsIt && !(feel && !OWN_PHOTO.test(msg) && !ANOTHER_PERSON.test(msg))) {
    const child = CHILD.test(msg);
    const someoneElse = child || ANOTHER_PERSON.test(onMe(msg) ? msg.replace(/\bthem\b/gi, '') : msg);
    const photoOfThem = someoneElse && /\b(photo|pic|picture|selfie|upload)/i.test(msg);
    // It never suggests a photo of someone else. If the shopper asks, it is their choice and that person's, not ours.
    const theirs = photoOfThem && !child;
    const own = theirs || (!someoneElse && (wantsMe || OWN_PHOTO.test(msg)));
    const brandView = !own && (BRAND_VIEW.test(msg) || wantsModel(msg) || (someoneElse && !item.brand_view));
    const what = item.tryon_mode === 'in-space' ? 'in your space' : item.tryon_mode === 'in-hand' ? 'in your hand' : 'on you';
    const say = theirs
      ? `Of course. Choose a photo they're happy for you to use, and I'll show it ${item.tryon_mode === 'in-space' ? 'in their space' : item.tryon_mode === 'in-hand' ? 'in their hand' : 'on them'}. It shows the look, not the fit.`
      : photoOfThem && !item.brand_view
        ? "I don't use photos of children. Here are the store's own photos instead."
      : !own && !item.brand_view && brandView
        ? "We don't have this one on a model yet. Here are its product photos."
      : photoOfThem
        ? `I don't use photos of children. I can show it on our model instead${item.tryon_mode === 'on-body' ? ', and help you find their size' : ''}.`
      : someoneElse
        ? `I can show it on our model, which gives a sense of the look${item.tryon_mode === 'on-body' ? ', not the fit. For the fit, I can help you find their size' : ''}.`
      : own
        ? `Of course. Choose a photo and I'll show the ${item.title} ${what}. It stays in your browser.`
        : brandView
          ? 'Of course.'
          : 'Of course. How would you like to see it?';
    return {
      say,
      tasting: item.handle,
      tasting_photo: own,
      tasting_brand: brandView,
      chips: someoneElse && item.tryon_mode === 'on-body' ? ['Help me with their size'] : [],
      remember,
      decision: { ...decision, rule: 'tasting_request', reason: theirs ? 'shopper chose to use a photo of someone else' : photoOfThem ? 'photo of a child declined' : own ? 'shopper asked to use their photo' : 'shopper asked to see it' },
    };
  }

  // 4. Conversation: a small model picks the skills (code keeps the open-problem rule), the model answers, then code checks every action.
  // A short reply ("M", "Not sure") continues the topic before it, so the word lists route on the last shopper message too.
  const lastShopper = [...(input.history || [])].reverse().find((h) => h.role === 'shopper')?.text || '';
  const short = (input.message || '').trim().split(/\s+/).length < 4;
  const visitSaid = [input.message || '', ...(input.history || []).filter((h) => h.role === 'shopper').map((h) => h.text)];
  let skills;
  if (env.SKILL_CHOICE === 'words') skills = pickSkills({ message: short ? `${lastShopper} ${input.message || ''}` : input.message, event: input.event }); // the old way, kept as a switch to roll back
  else {
    const choice = await chooseSkills(env, { message: input.message, history: input.history, event: input.event, problem: visitSaid.some(openProblem) });
    decision.skill_choice = choice;
    skills = choice.skills;
  }
  let courtesy = courtesyFor(brand, skills, input, memory);
  let packaging = !visitSaid.some(openProblem) && visitSaid.some(packagingComplaint);
  // Before any discount, a small model checks for a problem the word lists missed. Unsure or failed counts as open.
  if (courtesy) {
    const check = await problemCheck(env, input.message, input.history);
    decision.problem_check = check;
    if (check.open) { courtesy = null; skills.splice(0, skills.length, 'recovery'); }
    else if (check.packaging) { courtesy = null; packaging = check.packaging_said; } // not a problem, but no discount right after a packaging complaint
  }
  if (courtesy && !skills.includes('courtesy')) skills.push('courtesy');
  if (packaging) decision.packaging = true;
  const history = (input.history || [])
    .slice(-8)
    .map((h) => (h.role === 'event' ? `[${h.text}]` : `${h.role === 'advisor' ? 'Advisor' : 'Shopper'}: ${h.text}`))
    .join('\n');

  // Everything that stays the same between replies goes first, so Gemini can reuse it (implicit caching):
  // faster and cheaper. What changes per reply comes after.
  const system = `${brand.guidance}\n\nVoice notes: ${brand.profile.voice}\n\n${PLATFORM}\n\n${more ? 'Some of this store\'s products (it has more; these include what its search found for this shopper). Never say the store does not have something: say what you found' : 'Catalog of this store'}:\n${catalogLines(products)}\n\nReturns: ${brand.profile.returns_policy}`;
  const notes = current ? await insightsFor(env, shop, current.handle) : [];
  const ownTop = compareOwnTop(chartFor(brand.profile, current?.handle), current?.variants, readOwnTop(input.message, [...(input.history || [])].reverse().find((h) => h.role === 'advisor')?.text));
  // The shopper asked to be exact, and measurements are on record: offer the flat-tee check.
  const exact = !ownTop && !skills.includes('gifting') && wantsExactFit(input.message, lastShopper);
  const flatCheck = exact && !!current?.measurements;
  // Between two sizes: one clear starting point and one easy question. No measuring.
  // Stock first: no point choosing between two sizes when one or both are sold out.
  const between = isBetweenSizes(input.message) ? input.message : isBetweenSizes(lastShopper) && isFitChoice(input.message) ? lastShopper : '';
  const stock = between ? namedStock(between, current?.sizes) : { inStock: [], soldOut: [] };
  const noChoice = !!between && stock.soldOut.length > 0 && !skills.includes('gifting');
  const easyFit = !noChoice && !ownTop && !exact && !skills.includes('gifting') && current?.sizes?.length > 1 && isBetweenSizes(input.message);
  if (easyFit) decision.fit = { asked: 'how they like it to fit' };
  // The shopper tapped their answer: name the size and stop asking.
  const fitChosen = !noChoice && !exact && isFitChoice(input.message) && isBetweenSizes(lastShopper);
  if (fitChosen) decision.fit = { chose: input.message };
  const note = fitNote(current);
  if (noChoice) decision.fit = { sold_out: stock.soldOut, in_stock: stock.inStock };
  if (flatCheck) decision.fit = { offered: 'flat top check' };
  if (ownTop) decision.fit = { own: ownTop.own, result: ownTop.result, size: ownTop.sizes || ownTop.size };
  const prompt = `${productBlock(current, notes)}
${compareText(ownTop, current?.variants || [])}
${modelsLine(brand.profile, current)}
${mentionedBlock(products, current, `${lastShopper} ${input.message || ''}`)}
${(brand.profile.brand_stories || []).length ? `How things are made (brand stories you may use when relevant): ${brand.profile.brand_stories.join(' ')}` : ''}

${skills.length ? `Skills for this moment:\n${skillBlock(skills, brand.interview)}` : ''}

${courtesy ? `Courtesy granted for this moment (${courtesy.moment}: ${courtesy.reason}). You may offer up to ${courtesy.percent}% off, once, with the reason, if it feels natural. How it works: it is applied automatically to anything the shopper adds to the bag in this conversation. Say exactly that, for example "I'll take 10% off if you'd like it". Never say it was applied to an account, an order or a past purchase. If it does not fit, do not offer it. Set courtesy_offered accordingly.` : 'No courtesy is granted in this moment. Do not offer or promise any discount.'}

Conversation so far:
${history || '(none)'}

Shopper: ${input.message || ''}${packaging ? '\n\nFor this reply: the shopper mentioned that packaging from an earlier order arrived damaged. It is not an open problem and does not need the team. Start with one short, warm apology for the packaging, then help with what they want now. Set handoff to false, do not promise that anyone will follow up, and do not offer a discount.' : ''}${health ? '\n\nFor this reply: the shopper mentioned an injury, allergy, pregnancy or health condition. Do not say the product is safe or suitable for it, or will help with it. Do not suggest or name any other product. Share a recorded fact about this product if it helps, say you cannot advise on their health, and suggest they ask a health professional.' : ''}${feel ? '\n\nFor this reply: a photo from the brand is shown under your answer. Set photo to the handle of the product you answer about, or null if it is not about one product. You cannot see the photo, so never describe it and never say what it proves. Give the recorded details of that fabric, then say what is not recorded. Do not offer any other picture.' : ''}${noChoice ? `\n\nFor this reply: the shopper is between two sizes. Sold out: ${stock.soldOut.join(', ')}. ${stock.inStock.length ? `In stock: ${stock.inStock.join(', ')}. Say so first. Offer it only as the size that is available, and do not say it will fit. ${note ? `Fit note: ${note}` : 'There is no fit note.'}` : `Neither of their sizes is in stock. Say so first. Other sizes in stock: ${(current?.sizes || []).filter((z) => z.available).map((z) => z.size).join(', ') || 'none'}. Do not suggest one of them as a replacement. Offer to look for a similar piece in their size.`} Do not ask which fit they like or mention measuring. Leave ask_size empty. Two short sentences.` : ''}${flatCheck && !noChoice ? '\n\nFor this reply: the shopper wants to be exact about the size. Do not ask which size they usually wear, and leave ask_size empty. In two short sentences, give the fit note, then suggest laying a top they love flat, measuring it from armpit to armpit and sending you the number in cm or inches.' : ''}${easyFit ? `\n\nFor this reply: the shopper is between two sizes. Do not ask which size they usually wear, leave ask_size empty, and do not mention measuring or measurements. If they named another brand, name it and say in a few words that you have not compared its size chart. ${note ? `Fit note: ${note} If it says which size to take, name one of their two sizes as the place to start. If it only describes the style, share it and do not pick a size yet. Say what the larger size would change only if the note says so. Never say there is no fit note.` : 'There is no fit note, so do not describe this piece\'s fit or pick a size yet.'} Never mention any part of the body. At most two short sentences, then end with exactly this question: How do you like it to fit?` : ''}${fitChosen ? `\n\nFor this reply: the shopper was between two sizes ("${lastShopper}") and chose "${input.message}". Name one of those two sizes in one or two short sentences, and ask nothing else about size. Leave ask_size empty. ${note ? `Fit note: ${note} If it does not say how sizes run, as designed means the smaller of their two sizes and roomier means the larger. Call it a starting point. Do not add to the fit note` : 'There is no fit note, so do not describe this piece\'s fit. Closer means the smaller of their two sizes and roomier means the larger one. Say only which size is the starting point and that it is the smaller or larger of the two. Say nothing about the cut, shape, silhouette, comfort or how it will look or feel.'}` : ''}`;

  const ask = () => generateJson(env, env.CHAT_MODEL, { system, parts: [{ text: prompt }], temperature: 0.2, think: env.CHAT_THINKING || 'low' });
  let reply = await ask();
  // Now and then the model's answer cannot be read. Ask once more, and never show a shopper a blank reply.
  if (!String(reply.data?.say || '').trim()) {
    const first = reply;
    reply = await ask();
    for (const k of ['ms', 'tokens', 'thinking', 'input', 'cached']) reply[k] += first[k];
    decision.retried = 'unreadable answer';
    if (!String(reply.data?.say || '').trim()) {
      reply.data = { say: "Sorry, I couldn't put that answer together. Could you ask it another way?", reason: 'unreadable answer twice' };
      decision.guardrail = 'no blank replies';
    }
  }
  const { data, ms, tokens, thinking, input: inTokens, cached } = reply;

  const byHandle = Object.fromEntries(products.map((p) => [p.handle, p]));
  const asksCompare = /compar|difference|versus|vs\.?|or the/i.test(input.message || '');
  const tastedAlready = (input.history || []).some((h) => h.role === 'event' && h.handle === data.tasting);
  // Tappable replies are checked in code: no returns talk the shopper did not start, no assumed sizes.
  const shopperTalk = [input.message || '', ...(input.history || []).filter((h) => h.role === 'shopper').map((h) => h.text)].join(' ');
  let chips = (data.chips || []).map(String).filter((c) => RETURNS_TALK.test(shopperTalk) || !RETURNS_TALK.test(c));
  const sized = flatCheck || noChoice || easyFit || fitChosen || ownTop ? null : byHandle[data.ask_size] || (chips.some((c) => SIZE_CHIP.test(c)) ? current : null);
  if (sized && sized.sizes.length > 1 && sized.sizes.length <= 12) {
    const sizes = sized.sizes.filter((z) => z.available).map((z) => z.size);
    chips = [...sizes, 'Not sure'];
    decision.sizes_from = sized.handle;
  } else chips = chips.filter((c) => !SIZE_CHIP.test(c) && !(flatCheck && /\d/.test(c))).slice(0, 3); // Never offer a measurement the shopper has not taken.
  if (easyFit) chips = fitChoices(current);
  if (feel) { chips = chips.filter((c) => !PICTURE_CHIP.test(c)); data.tasting = null; }
  // This word means nothing to a shopper.
  chips = [...new Set(chips.map((c) => (/\btasting\b/i.test(c) ? current?.see_chip : c)).filter(Boolean))];
  if (health) {
    data.show = []; data.cart = null; data.tasting = null; data.ask_size = null;
    chips = chips.filter((c) => !/\b(show|find|see|suggest|recommend|buy|add|tell me about (the|a))\b/i.test(c));
    // It must not offer another product for a health problem, even in words.
    const named = products.some((p) => p !== current && p.title.length > 6 && String(data.say || '').toLowerCase().includes(p.title.toLowerCase().split(/ [-|] |,/)[0]));
    if (named || !/professional|doctor|physio|pharmacist|dermatologist|p(a)?ediatric|pediatra|profissional|médic|farmac/i.test(String(data.say || ''))) {
      data.say = PORTUGUESE.test(msg) ? 'Não posso dar conselhos de saúde. Pergunte a um profissional de saúde se isto é adequado para si. Posso ajudar com outras dúvidas sobre o produto.' : "I can't advise on health. Please ask a health professional whether this is right for you. I can help with other questions about the product.";
      decision.guardrail = 'health: safe reply';
    }
  }
  // The photo is always of the product the answer is about. No clear product, no photo.
  const pictured = feel ? byHandle[data.photo] : null;
  const out = {
    say: String(data.say || '').trim(),
    chips,
    show: (data.show || [])
      .filter((h) => byHandle[h] && (asksCompare || h !== input.handle))
      .slice(0, 3)
      .map((h) => card(byHandle[h])),
    tasting: byHandle[data.tasting] && MODE_LABEL[byHandle[data.tasting].tryon_mode] && !tastedAlready ? data.tasting : null,
    handoff: !!data.handoff && !packaging, // a packaging complaint alone is not for the team
    photo: photoOf(pictured) ? { handle: pictured.handle, title: pictured.title, url: photoOf(pictured), checked: pictured.brand_view } : null,
  };

  // Honesty: the advisor may only say an image is there when the Tasting is actually offered.
  if (!out.tasting && current && MODE_LABEL[current.tryon_mode] && /\b(here is how|here's how|here it is on|looks when worn|see (it|how it looks) below)\b/i.test(out.say)) {
    out.say = 'I can show you. How would you like to see it?';
    out.tasting = current.handle;
    decision.guardrail = 'claimed an image without the Tasting';
  }

  // Never say we can't use the shopper's photo when we can.
  if (current && MODE_LABEL[current.tryon_mode] && !health && !feel && deniesPhotos(out.say)) {
    if (image?.failed && imaged) Object.assign(out, explainFailure(imaged.title, image, imaged.see_chip), { tasting: null });
    else Object.assign(out, { say: `I can show the ${current.title} ${current.tryon_mode === 'in-space' ? 'in a photo of your space' : 'on your own photo'}. Choose a photo to start.`, chips: [], tasting: current.handle, tasting_photo: true });
    out.show = []; data.cart = null;
    decision.guardrail = "replaced a false claim that photos can't be used";
  }
  // After a failed image, the next step is to help, not to sell.
  if (image?.failed) out.chips = out.chips.filter((c) => !/\b(cart|bag|buy|checkout)\b/i.test(c));

  // Guardrail: a discount can only appear when the code granted a courtesy for this moment,
  // and never in a reply that hands the shopper to the team, however the problem was worded.
  if (offersDiscount(out.say) && (out.handoff || !(courtesy && data.courtesy_offered))) {
    out.say = removeDiscounts(out.say) || (out.handoff ? "I'm sorry about that. This needs help from the team." : 'How else can I help?');
    decision.guardrail = 'removed an ungranted discount';
  } else if (courtesy && data.courtesy_offered) {
    out.courtesy = { moment: courtesy.moment, percent: courtesy.percent, code: courtesy.code };
    decision.courtesy = courtesy.moment;
  }

  // Cart: only real, available variants.
  if (data.cart && byHandle[data.cart.handle]) {
    const p = byHandle[data.cart.handle];
    const want = String(data.cart.size || '').toLowerCase();
    // A size can come in several colours. Add it only when one option is left, and never choose the colour for the shopper.
    const sameSize = p.variants.filter((x) => (x.size || '').toLowerCase() === want);
    const v = p.variants.find((x) => x.title.toLowerCase() === want) || (sameSize.length === 1 ? sameSize[0] : null) || (p.variants.length === 1 ? p.variants[0] : null);
    if (v && v.available) {
      const code = (out.courtesy?.code || (memory.courtesy_code ?? null)) || null;
      const quantity = Math.max(1, Number(data.cart.quantity) || 1);
      const number = (String(v.id).match(/(\d+)(?:\?.*)?$/) || [])[1];
      // On the brand's own store, the page adds it to the store's bag and only says so once Shopify confirms.
      out.cart = input.store_cart && number
        ? { ok: true, pending: true, variant_id: Number(number), quantity, code, title: p.title, size: v.title }
        : { ...(await createCart(shop, v.id, quantity, country, code)), title: p.title, size: v.title };
    } else {
      out.say += v ? ' That size is sold out right now.' : sameSize.length > 1 ? ' Which colour would you like?' : ' Which size would you like?';
      decision.guardrail = v ? 'blocked sold-out variant' : sameSize.length > 1 ? 'asked for colour before cart' : 'asked for size before cart';
    }
  }

  // Honesty: never say something is in the bag unless a cart was really created.
  if (!out.cart?.ok && /\b(added|adding|put|placed)\b[^.]*\b(bag|cart|basket)\b|\bin your (bag|cart|basket)\b/i.test(out.say)) {
    out.say = out.say.replace(/[^.]*(\b(added|adding|put|placed)\b[^.]*\b(bag|cart|basket)\b|\bin your (bag|cart|basket)\b)[^.]*\.\s*/gi, ' ').replace(/\s{2,}/g, ' ').trim();
    if (!out.say) out.say = 'Which size would you like?';
    decision.guardrail = (decision.guardrail ? decision.guardrail + '; ' : '') + 'removed a cart claim with no cart';
  }

  return { ...out, remember, skills, decision: { ...decision, rule: 'model', skills, model: env.CHAT_MODEL, ms, tokens, thinking, input_tokens: inTokens, cached, reason: data.reason || '' } };
}

export function card(p) {
  return { handle: p.handle, title: p.title, price: p.price_min, price_max: p.price_max, image: p.image, tryon_mode: p.tryon_mode, kind: p.kind, brand_view: p.brand_view, see_chip: p.see_chip, help_chip: p.help_chip, accessory: p.accessory, image_blocked: p.image_blocked, available: p.variants.some((v) => v.available), url: p.url };
}
