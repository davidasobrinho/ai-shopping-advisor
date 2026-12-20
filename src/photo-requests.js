// What a shopper wants to see, on whom, and what to say when an image fails. All in code, so the model can't get it wrong.
// Free check: node evals/photo-requests-check.mjs

const clean = (s) => String(s || '').replace(/[’‘]/g, "'");
const plain = (s) => clean(s).toLowerCase().replace(/\b(t-?shirts?|shirts?)\b/g, 'tee').replace(/\btees\b/g, 'tee').replace(/\bcaps\b/g, 'cap').replace(/\b(sweaters?|sweatshirts?|jumpers?|knitwear)\b/g, 'knit');
const wordsOf = (s) => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const shortTitle = (p) => p.title.toLowerCase().replace(/\b(b\.cork|cork|sobri)\b/g, ' ');

// Products named in the text: by their short name, or with every word of it in any order ("the white tee" is "SOBRI Tee, White").
export function namedProducts(products, text) {
  const t = clean(text).toLowerCase();
  const said = new Set(wordsOf(text));
  return products.filter((p) => {
    const key = shortTitle(p).replace(/,.*$/, '').replace(/\s+/g, ' ').trim();
    if (key.length > 3 && t.includes(key)) return true;
    const words = shortTitle(p).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
    return words.length > 1 && words.every((w) => said.has(w));
  });
}

// What kind of thing it is: "Cork Baseball Cap" is a cap.
const nounOf = (p) => wordsOf(p.title.replace(/\s*(,| - | \| ).*$/, '')).pop() || '';
const BOTH = /\b(both|together|(these|those|the) two|two (products|pieces|items|things)|(these|those) (products|pieces|items|things)|all (of them|three)|them (both|all))\b/i;

// The products to show. Several means asking which comes first, because each image shows one product.
export function askedProducts(products, msg, history = []) {
  const can = products.filter((p) => p.tryon_mode && p.tryon_mode !== 'none');
  const named = namedProducts(can, msg);
  const said = new Set(wordsOf(msg));
  const nouns = [...new Set(can.map(nounOf))].filter((n) => n.length > 2 && said.has(n));
  if (nouns.length > 1) {
    // "The cap and the white tee": the tee is named, but more than one cap fits.
    const rest = nouns.filter((n) => !named.some((p) => nounOf(p) === n));
    return [...new Set([...named, ...rest.flatMap((n) => can.filter((p) => nounOf(p) === n))])];
  }
  if (named.length) return named;
  if (!BOTH.test(clean(msg))) return [];
  // "Both of these": the last two products they talked about, newest first.
  const found = [];
  for (const h of [...history].reverse()) {
    const here = [...can.filter((p) => h.handle === p.handle), ...namedProducts(can, h.text)];
    for (const p of here) if (!found.includes(p)) found.push(p);
    if (found.length > 1) break;
  }
  return found;
}
export const wantsSeveral = (msg, list) => list.length > 1 || BOTH.test(clean(msg));

// "On me", "in me", "on my photo", "upload my pics". A wish to see it, not a question about fit ("is it tight on me?").
const SEE = /\b(try|trying|tried|show|see|look|looks|put|wear|wearing|preview|imagine|picture|visuali[sz]e|upload|use|add)\b/i;
const ON_ME = /\b(on|in|onto) (me|myself)\b/i;
const MY_PHOTO = /\bupload\b|\bmy (own )?(photos?|pics?|pictures?|selfies?)\b/i;
const REFUSES = /\b(don't|do not|won't|rather not|without)\b[^.?!]{0,30}\b(upload|uploading|share|sharing|use|using|give|giving)?[^.?!]{0,12}\b(upload|my (own )?(photos?|pics?|pictures?|selfies?))/i;
export const refusesPhoto = (msg) => REFUSES.test(clean(msg)) && !/\b(you|it|that|this) (don't|do not|won't)\b|\b(don't|do not|won't) you\b/i.test(clean(msg));
export const onMe = (msg) => ON_ME.test(clean(msg));
export const wantsOwnPhoto = (msg) => !refusesPhoto(msg) && ((ON_ME.test(clean(msg)) && SEE.test(msg)) || (MY_PHOTO.test(clean(msg)) && SEE.test(msg)));
export const wantsModel = (msg) => SEE.test(msg) && /\b(on|onto|to|in|with) (a|the|your) models?\b/i.test(clean(msg));

// The latest image. A failed one is never treated as something to edit, and neither is an older one behind it.
export function lastImage(history = [], within = 6) {
  const e = [...history].slice(-within).reverse().find((h) => h.role === 'event' && h.handle && /^Tasting (shown|failed)/.test(h.text || ''));
  if (!e) return null;
  return { handle: e.handle, failed: /^Tasting failed|\(fallback/.test(e.text), own: /own photo/.test(e.text), reason: (e.text.match(/Reason: (\w+)/) || [])[1] || 'quality' };
}

// A complaint or question about a failed image.
const ABOUT_FAILURE = /\b(what happened|what('s| is| went) wrong|went wrong|why (not|didn't|did not|can't|couldn't)|didn't|did not|doesn't|does not|not (showing|working|there|on me|in me|my)|not me|where('s| is| are)|(can't|cannot) see|(no|blank|broken|empty|missing|wrong) (photos?|pics?|pictures?|images?)|(photos?|pics?|pictures?|images?) (is|are|was|looks?) (blank|broken|empty|missing|wrong|gone)|my (own )?(photos?|pics?|pictures?|selfies?))\b/i;
export const asksAboutFailure = (msg) => ABOUT_FAILURE.test(clean(msg));
export const wantsAnotherPhoto = (msg) => /\b(another|different|new|other) (photo|pic|picture|selfie)\b/i.test(clean(msg));
export const wantsRetry = (msg) => /\b(redo|re-do|repeat|retry|again|one more time)\b/i.test(clean(msg));

// Say what happened, then give a way forward. Never a reason that was not recorded, and never the cart.
export function explainFailure(title, image, seeChip) {
  const where = image.own ? ' on your photo' : '';
  const see = seeChip && !/photo|my /i.test(seeChip) ? [seeChip] : [];
  if (image.reason === 'resting') return { say: `I'm sorry, I can't make new images right now. That's why you didn't see the ${title}${where}.`, chips: see };
  if (image.reason === 'declined') return { say: `I'm sorry, I can't make that image of the ${title}.`, chips: see };
  const why = image.reason === 'error'
    ? `I'm sorry, something went wrong while I was making the image of the ${title}${where}.`
    : `I'm sorry, I couldn't make a good enough image of the ${title}${where}.`;
  return image.own
    ? { say: `${why} You can try again with the same photo or choose another.`, chips: ['Try again with this photo', 'Choose another photo', ...see] }
    : { say: `${why} We can try again.`, chips: ['Try again', ...see] };
}

// A reply that says we can't do what we can: use the shopper's photo.
const CANNOT = /\b(can't|can not|cannot|unable to|not able to|don't|do not|isn't possible to|not possible to)\b[^.?!]{0,50}\b(process|accept|upload|receive|handle|use|access|work with|support|show|see|view|edit)\b[^.?!]{0,40}\b(your (own )?|personal |uploaded |image |photo )(photos?|pictures?|images?|selfies?|uploads?)\b/i;
const ONLY_MODELS = /\b(rather than|not|instead of)( directly)? on (you|your (own )?(photos?|pictures?|body))\b|\bonly (shows?|shown|see|seen|appears?|works?)\b[^.?!]{0,30}\bon (our|the|a) models?\b/i;
// It's true that a photo can't tell us someone's size, so that isn't replaced. Neither is a no to a child's photo.
export const deniesPhotos = (say) => !/\b(child|children|kids?|baby|babies|toddlers?|teens?|under 18)\b/i.test(say)
  && (ONLY_MODELS.test(clean(say)) || clean(say).split(/[.?!]/).some((s) => CANNOT.test(s) && !/\b(sizes?|sizing|fits?|measure\w*)\b/i.test(s)));
