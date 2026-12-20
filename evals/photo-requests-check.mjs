// Free checks for photo requests, several products, failed images and false claims. No model calls.
// Usage: node evals/photo-requests-check.mjs
import { askedProducts, wantsSeveral, wantsOwnPhoto, refusesPhoto, wantsModel, lastImage, asksAboutFailure, explainFailure, deniesPhotos } from '../src/photo-requests.js';

const P = [['cork-pocket-tee-black', 'Cork Pocket Tee, Black'], ['sobri-tee-white', 'SOBRI Tee, White'], ['cork-pocket-knit-black', 'Cork Pocket Knit, Black'], ['cork-baseball-cap', 'Cork Baseball Cap'], ['bcork-flat-cap', 'B.CORK Flat Cap'], ['cork-zip-wallet', 'Cork Zip Wallet', 'in-hand']].map(([handle, title, tryon_mode = 'on-body']) => ({ handle, title, tryon_mode }));
const talk = [
  { role: 'shopper', text: 'put the cap and the white tee on the model' },
  { role: 'advisor', text: 'Which cap would you like to see, the Cork Baseball Cap or the B.CORK Flat Cap?' },
  { role: 'shopper', text: 'Cork Baseball Cap' },
  { role: 'advisor', text: 'Here is the Cork Baseball Cap paired with the white tee.' },
  { role: 'event', text: 'Tasting shown: Cork Baseball Cap, on a model', handle: 'cork-baseball-cap' },
  { role: 'advisor', text: 'Would you like me to add the Cork Baseball Cap to your cart?' },
];
let bad = 0, n = 0;
const check = (name, ok) => { n++; if (!ok) { bad++; console.log('✗ ' + name); } };
const asked = (m, h = talk) => askedProducts(P, m, h).map((p) => p.handle).sort().join();

for (const m of ['can you show these two products on me', "I'd like to see how both products look on me", 'let me upload my photo and see both products', 'put them both on me', 'can I try it on me?', 'how would it look on me', 'show the cap on my photo', 'use my selfie']) check('wants their own photo: ' + m, wantsOwnPhoto(m));
for (const m of ['is it tight on me?', 'what size am I?', 'is it good for summer?', "I don't want to upload my photo", 'show it on a model', 'can I see the size chart?', 'without using my photo, which size?']) check('not a photo request: ' + m, !wantsOwnPhoto(m));
check('"you don\'t use my photo" is a complaint, not a refusal', !refusesPhoto("why don't you use my photo?"));
check('"on the model" asks for a model', wantsModel('put the cap and the white tee on the model'));

const two = 'cork-baseball-cap,sobri-tee-white';
for (const m of ['can you show these two products on me', "I'd like to see how both products look on me", 'let me upload my photo and see both products']) check('remembers both products: ' + m + ' -> ' + asked(m), asked(m) === two && wantsSeveral(m, askedProducts(P, m, talk)));
check('two kinds of product, with two possible caps: ' + asked('put the cap and the white tee on the model', []), asked('put the cap and the white tee on the model', []) === 'bcork-flat-cap,cork-baseball-cap,sobri-tee-white');
check('a button names one product', asked('Show the SOBRI Tee, White on my photo') === 'sobri-tee-white' && asked('Show the Cork Baseball Cap on my photo') === 'cork-baseball-cap');
check('"it" names no product', asked('can I try it on me?') === '');

const failed = [...talk, { role: 'event', text: "Tasting failed: Cork Baseball Cap, on the shopper's own photo. Reason: quality. No new image was shown", handle: 'cork-baseball-cap' }, { role: 'shopper', text: "it isn't showing on my picture" }];
const img = lastImage(failed);
check('a failed image hides the older one', img?.failed && img.own && img.reason === 'quality');
check('an older kind of record also counts as failed', lastImage([{ role: 'event', text: "Tasting shown: Cap, on the shopper's own photo (fallback to the brand photos)", handle: 'x' }])?.failed === true);
check('an image that worked is not failed', lastImage(talk)?.failed === false);
for (const m of ["it isn't showing on my picture", 'what happened?', 'where is my photo?', "that's not me", 'there is no image', 'the picture is blank']) check('asks about a failed image: ' + m, asksAboutFailure(m));
for (const m of ['thanks', 'ok, show me another piece', 'which cap is best for summer?']) check('not about a failed image: ' + m, !asksAboutFailure(m));
const quality = explainFailure('Cork Baseball Cap', img, 'See it on a model');
check('it says what happened, and how to continue: ' + quality.chips.join(' / '), /couldn't make a good enough image/.test(quality.say) && quality.chips[0] === 'Try again with this photo' && !/cart|bag/i.test(quality.say + quality.chips));
check('no second try when images are resting', !explainFailure('Cap', { own: true, reason: 'resting' }, 'See it on a model').chips.some((c) => /again|photo/i.test(c)));

for (const s of ["Sorry, I can't process personal image uploads.", 'The preview shows the pieces on our models rather than on you. Which size do you wear?', 'Our previews show the pieces on our models rather than directly on you.', "I can’t use your photo.", "I'm unable to accept photo uploads.", 'It only works on our models.']) check('catches a false claim: ' + s, deniesPhotos(s));
for (const s of ["I don't use photos of children.", "I can't use your photo to work out your size.", "I can't tell your size from your photo.", 'An AI image cannot show how fabric feels.', 'Your photo stays in your browser and is not saved by us.', 'The tee fits true to size.', 'Choose a photo, and I will show it on you.']) check('keeps a true answer: ' + s, !deniesPhotos(s));

console.log(bad ? `${bad} of ${n} checks failed` : `All ${n} photo request checks passed.`);
process.exit(bad ? 1 : 0);
