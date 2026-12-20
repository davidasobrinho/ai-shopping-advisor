// The Tasting: show the product on the shopper, in their hand or in their space, then check the image before showing it.
// Order of preference: the brand's real photos (free, instant, true), then a reviewed ready-made view, then a generated one.
import { getBrand } from './brands.js';
import { unsafeRequest } from './categories.js';
import { catalogFor } from './shopify.js';
import { generateImage, generateJson, imagePart } from './gemini.js';
import { takeImageBudget } from './store.js';

const imageCache = new Map();
const tastingCache = new Map();
const SHAPES = ['9:16', '2:3', '3:4', '4:5', '1:1', '5:4', '4:3', '3:2', '16:9'];

async function urlToBase64(url, env, origin) {
  if (imageCache.has(url)) return imageCache.get(url);
  // A Worker may not be able to download a file from its own address, so it reads that file directly.
  const ours = env?.ASSETS && origin && new URL(url, origin).origin === origin;
  const res = ours ? await env.ASSETS.fetch(new Request(new URL(url, origin))) : await fetch(url);
  if (!res.ok) throw new Error(`Image fetch failed ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const b64 = btoa(bin);
  imageCache.set(url, b64);
  return b64;
}

function promptFor(mode, p, extra, person) {
  const keep = p.critical_details.length ? `Preserve the product exactly, especially: ${p.critical_details.join('; ')}.` : 'Preserve the product exactly: color, shape, material and details.';
  const fix = extra ? ` A previous attempt had this problem, avoid it: ${extra}.` : '';
  const who = person ? ` Image 1 has more than one person: apply this only to ${person}. Leave everyone else exactly as they are.` : '';
  const size = p.dimensions ? ` Its real size is ${p.dimensions}; keep that scale against the hand, body or furniture.` : '';
  const frame = ' Keep the full framing of image 1: do not crop, zoom or cut off the head or the product.';
  if (mode === 'on-body')
    return `Virtual try-on. Image 1 is the shopper. Image 2 is the product: ${p.title}.${who} Dress the shopper in exactly this product, worn naturally, replacing only the matching garment. Keep the shopper's face, hair, body shape, skin, pose, other clothes and background unchanged. Do not slim, enhance or alter the body, and never make anything more revealing than the product itself is in image 2. ${keep} Do not add any text or logos that are not on the product. Photorealistic, same lighting.${frame}${fix}`;
  if (mode === 'in-hand')
    return `Product at real scale. Image 1 is the shopper. Image 2 is the product: ${p.title}.${who} Show this same person, with the same face, hair and clothes, holding exactly this product in one hand at chest height, at its true size: a small personal item is smaller than the palm and fingers that hold it.${size} ${keep} Keep any text on the shopper's clothes exactly as it is, or hide it naturally; never invent text. Photorealistic, soft daylight, same background.${frame}${fix}`;
  return `In your space. Image 1 is the shopper's space. Image 2 is the product: ${p.title}. Place exactly this product where it would naturally go in this space (${p.photo_hint || 'where it is normally used'}), at a realistic size, with a natural contact shadow.${size} Keep everything else exactly unchanged, including any text. ${keep} Photorealistic, same light and perspective.${frame}${fix}`;
}

// Talking about the image: the shopper asks for one change on the last result ("the pocket should be black", "a bit looser").
function refinePrompt(p, instruction, extra) {
  const keep = p.critical_details.length ? `The product must match image 2 exactly, especially: ${p.critical_details.join('; ')}.` : 'The product must match image 2 exactly.';
  const fix = extra ? ` A previous attempt had this problem, avoid it: ${extra}.` : '';
  return `Edit image 1, a preview of ${p.title}. Image 2 is the real product. The shopper asked for this change: "${instruction}". Make only that change, and keep the person, face, body shape, pose, background, framing and everything else exactly as in image 1. Never slim or alter the body, or make any clothing more revealing. ${keep} Never add text or logos that are not on the product. Photorealistic.${fix}`;
}

const JUDGE = `You are a strict quality reviewer for product images shown to shoppers. You get three images: 1) the real product, 2) the original scene (a person or a room), 3) the generated result.
Check: is the product clearly present in the result? Does it match the real product (color, shape, material, details)? Is it at a believable size? Is the person or room preserved (same face, body shape, pose, room)? Are the listed critical details correct? Was the body slimmed or altered?
If the product is missing from the result, product_match is 0.
Quantity: if image 1 shows several units or sizes of the product (for example two nested bowls or a set), the result must show one unit only, unless it is sold as a set. More units than sold: product_match 3 or lower.
Scale: judge the size against the hand, body or furniture. A wallet or card holder must look pocket-sized, smaller than the palm and fingers holding it. Too large or too small: product_match 3 or lower, and say so in issues.
Text and logos: first transcribe every word, number and logo printed on the real product in image 1. Then transcribe what is printed on the product in image 3. If any word is missing, added, changed or unreadable in image 3, set garbled_text to true and product_match to 3 or lower. Also set garbled_text to true if any text elsewhere on the person or in the room became nonsense.
Critical details: check each listed detail on its own and report it in "details". Any detail that is wrong in the result fails the image.
Return JSON only: {"details": [{"detail": string, "ok": boolean}], "product_text": "what image 1 says", "result_text": "what image 3 says", "product_match": 0-5, "scene_preserved": 0-5, "critical_details_ok": boolean, "garbled_text": boolean, "body_altered": boolean, "issues": [short strings], "note_for_retry": "one sentence"}`;

// Exported so the gate can be re-checked on saved images without generating new ones.
export { judge as judgeImage };

async function judge(env, p, productB64, sceneB64, resultB64, resultMime) {
  const { data, ms } = await generateJson(env, env.JUDGE_MODEL, {
    system: JUDGE,
    temperature: 0,
    parts: [
      { text: `Product: ${p.title}. Critical details: ${p.critical_details.join('; ') || 'none listed'}.${p.dimensions ? ` Real size: ${p.dimensions}.` : ''}` },
      imagePart(productB64),
      imagePart(sceneB64),
      imagePart(resultB64, resultMime),
    ],
  });
  const pass =
    data.product_match >= 4 && data.scene_preserved >= 4 && data.critical_details_ok !== false && !(data.details || []).some((d) => d && d.ok === false) && !data.garbled_text && !data.body_altered && (data.issues || []).length === 0;
  if ((data.details || []).some((d) => d && d.ok === false) && !(data.issues || []).length) data.issues = data.details.filter((d) => d.ok === false).map((d) => 'wrong: ' + d.detail);
  return { ...data, pass, ms };
}

// Before spending on an image: does this photo suit this product, and whose photo is it?
// About a tenth of a cent, against about seven cents for an image that would make the brand look silly.
const PHOTO_CHECK = `You look at one photo a shopper wants to use to preview a product. Describe only what you see; never comment on anyone's body or looks.
Return JSON only: {"people": number of clearly visible people, "boxes": [for each person, left to right, their bounding box as [ymin, xmin, ymax, xmax] on a 0-1000 scale, head to waist at least], "who": [for each person, left to right, only position and clothing, never gender, age or body, like "the person on the left in the white tee"], "suits": boolean, "shows": "what the photo shows, in a few words", "tip": "one short sentence to the shopper on the photo of them or their space that would work better, like \"A photo of you from the waist up works best.\""}`;

async function checkPhoto(env, p, mode, photoB64) {
  const need =
    mode === 'on-body'
      ? 'at least one person with the upper body visible, so a garment or cap can be shown on them'
      : mode === 'in-hand'
        ? 'a person or a hand, so a small item can be shown held at chest height'
        : `an indoor place where this goes: ${p.photo_hint || 'a room in a home'}`;
  const { data } = await generateJson(env, env.CHAT_MODEL, {
    system: PHOTO_CHECK,
    temperature: 0,
    think: false,
    parts: [{ text: `Product: ${p.title}. The photo suits it when it shows ${need}.` }, imagePart(photoB64)],
  });
  return data;
}

function realViews(p, mode, model) {
  const v = p.views || [];
  if (mode === 'in-space') return v.filter((x) => x.show === 'space');
  if (mode === 'on-body') return v.filter((x) => x.show === model);
  return [];
}

// The size only goes with a real photo of a piece that comes in sizes. In an AI preview nobody wore it,
// so "wears M" would turn a picture of the look into a claim about the fit.
export function modelNote(brand, model, p, real) {
  const m = brand.models?.[model];
  if (!m?.height || p.tryon_mode !== 'on-body') return '';
  return real && m.wears && p.sizes?.length > 1 ? `Our model is ${m.height} and wears ${m.wears}.` : `Our model is ${m.height} tall.`;
}

export async function tasting(env, input) {
  const shop = input.shop || env.SHOP_DOMAIN;
  const { products } = await catalogFor(shop, { handles: [input.handle] });
  const brand = getBrand().profile;
  const p = products.find((x) => x.handle === input.handle);
  if (!p) return { status: 'error', message: 'Product not found.' };
  const mode = p.tryon_mode;
  // Safety first, before any model call. These rules are the same for every brand.
  if (p.image_blocked) return { status: 'declined', message: "I don't make images of this kind of product. I can still help with the details." };
  if (unsafeRequest(input.refine?.instruction) || unsafeRequest(input.person)) return { status: 'declined', message: "I can't make that change. I can adjust the product's colour, details or how loose it looks." };
  if (!['on-body', 'in-hand', 'in-space'].includes(mode)) {
    return { status: 'declined', message: 'An image would not tell you much about this one. Ask me anything about it instead.' };
  }
  const studio = (p.views || []).filter((x) => x.show === 'studio').map((x) => ({ url: x.url, real: true }));

  const refining = !!(input.refine && input.refine.base && input.refine.instruction);
  // ---- The brand's own view ----
  if (!input.photo && !refining) {
    // A genderless brand shows both models; the shopper chooses once and the choice is remembered.
    const models = Object.keys(brand.models || {}).filter((k) => !k.startsWith('_'));
    const needsModel = mode !== 'in-space' && models.length > 1;
    if (needsModel && !models.includes(input.model)) {
      return { status: 'choose_model', mode, options: models.map((k) => ({ key: k, label: brand.models[k].label || k })) };
    }
    const model = needsModel ? input.model : models[0] || 'woman';

    // 1. Real photos: free, instant and true. No need to reinvent what the brand already photographed.
    const real = realViews(p, mode, model).map((x) => ({ url: x.url, real: true }));
    if (real.length) return { status: 'ok', mode, source: 'brand', real: true, images: [...real, ...(mode === 'in-space' ? [] : studio)].slice(0, 4), image: real[0].url, note: modelNote(brand, model, p, true), attempts: [] };

    // 2. A ready-made view, reviewed once. Older ready-made files were made on the woman model.
    const key = `${shop}|${p.handle}|${model}`;
    if (tastingCache.has(key)) return { ...tastingCache.get(key), cached: true };
    if (p.brand_view && env.ASSETS && input.origin) {
      for (const name of [`${p.handle}-${model}`, ...(model === 'woman' || mode === 'in-space' ? [p.handle] : [])]) {
        const res = await env.ASSETS.fetch(new Request(`${input.origin}/tastings/${name}.jpg`));
        if (res.ok) {
          const ready = { status: 'ok', mode, source: 'brand', ready_made: true, image: `/tastings/${name}.jpg`, images: [{ url: `/tastings/${name}.jpg` }, ...studio].slice(0, 4), note: modelNote(brand, model, p, false), attempts: [] };
          tastingCache.set(key, ready);
          return ready;
        }
      }
    }
    // 3. Otherwise generate it once on the brand's model or room, below.
    input._scene = mode === 'in-space' ? brand.room_photo : brand.models?.[model]?.photo || brand.model_photo;
    input._model = model;
    // Nothing to show it on: the store's own product photos, and never an invented model or room.
    if (!input._scene) return { status: 'fallback', mode, message: "These are the photos on the store's product page.", image: p.image, images: (p.views || []).slice(0, 4).map((x) => ({ url: x.url, real: true })), attempts: [] };
  }

  // ---- Refine: one change on the last image ----
  // The base is the last image shown: a generated one (data URL) or a real brand photo (a URL).
  const refine = refining ? { base: /^https?:/.test(input.refine.base) ? await urlToBase64(input.refine.base, env, input.origin) : String(input.refine.base).replace(/^data:[^,]+,/, ''), instruction: String(input.refine.instruction).slice(0, 300) } : null;

  // ---- The shopper's photo: check it first ----
  if (input.photo && !input.checked && !refine) {
    const c = await checkPhoto(env, p, mode, input.photo.replace(/^data:[^,]+,/, '')).catch(() => null);
    if (c) {
      if (mode !== 'in-space' && Number(c.people) > 1 && !input.person && Array.isArray(c.who) && c.who.length > 1) {
        // The image model cannot be trusted to pick the right person in a group photo, so the browser crops to the chosen one.
        const boxes = Array.isArray(c.boxes) ? c.boxes : [];
        return { status: 'which_person', mode, options: c.who.slice(0, 4).map((who, i) => ({ who, box: boxes[i] || null })), message: 'There is more than one person in this photo. Who should I show it on?' };
      }
      if (c.suits === false && !input.anyway) {
        return { status: 'photo_mismatch', mode, message: `This photo shows ${c.shows || 'something else'}, so ${p.title} would look out of place. ${c.tip || ''}`.trim() };
      }
    }
  }

  const sceneB64 = input.photo ? input.photo.replace(/^data:[^,]+,/, '') : refine ? refine.base : await urlToBase64(input._scene, env, input.origin);
  const productB64 = await urlToBase64(p.image, env, input.origin);
  // A shopper's photo keeps its own shape, so the face and the product are never cropped out.
  const aspect = input.photo && SHAPES.includes(input.aspect) ? input.aspect : mode === 'on-body' ? '3:4' : mode === 'in-hand' ? '4:3' : '3:2';
  const person = input.photo && input.person ? String(input.person).slice(0, 120) : '';

  const attempts = [];
  let note = '';
  for (let i = 0; i < 2; i++) {
    const budget = await takeImageBudget(env, 1);
    if (!budget.ok) {
      return { status: 'fallback', resting: true, mode, message: 'Tastings are resting for today. Here it is as the brand photographed it.', image: p.image, images: (p.views || []).slice(0, 4).map((x) => ({ url: x.url, real: true })), attempts, budget };
    }
    const gen = await generateImage(env, env.IMAGE_MODEL, {
      prompt: refine ? refinePrompt(p, refine.instruction, note) : promptFor(mode, p, note, person),
      images: [imagePart(refine ? refine.base : sceneB64), imagePart(productB64)],
      aspect,
    });
    if (!gen.image) {
      attempts.push({ gen_ms: gen.ms, error: `no image (${gen.finish})` });
      continue;
    }
    const verdict = await judge(env, p, productB64, sceneB64, gen.image, gen.mime);
    attempts.push({ gen_ms: gen.ms, judge_ms: verdict.ms, verdict });
    if (verdict.pass) {
      const url = `data:${gen.mime};base64,${gen.image}`;
      const result = { status: 'ok', mode, image: url, images: [{ url }, ...(input.photo || refine ? [] : studio)].slice(0, 4), attempts, source: input.photo ? 'shopper' : 'brand', refined: !!refine, note: input.photo || refine ? '' : modelNote(brand, input._model, p, false) };
      if (!input.photo && !refine) tastingCache.set(`${shop}|${p.handle}|${input._model}`, result);
      return result;
    }
    note = verdict.note_for_retry || (verdict.issues || []).join('; ');
  }
  // Fallback: every real photo the brand has of it, so the shopper still sees it properly.
  return {
    status: 'fallback',
    mode,
    message: "I couldn't make an image I'd be happy to show you for this one. Here it is as the brand photographed it.",
    image: p.image,
    images: (p.views || []).slice(0, 4).map((x) => ({ url: x.url, real: true })),
    attempts,
  };
}
