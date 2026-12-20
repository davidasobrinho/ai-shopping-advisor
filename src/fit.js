// Size help from the brand's garment measurements. The maths is done here, in code, never by the model.
// Every chart lists the products it covers, so one garment's measurements are never used for another.

const LABELS = {
  half_chest: 'chest, armpit to armpit',
  length: 'length from the highest point of the shoulder',
  shoulder_seam: 'one shoulder seam',
  sleeve_outside: 'outer sleeve',
};

export function chartFor(profile, handle) {
  return Object.entries(profile?.size_chart || {}).find(([k, c]) => !k.startsWith('_') && c?.sizes && (c.applies_to || []).includes(handle))?.[1] || null;
}

// Only the sizes the store sells, in the brand's order.
const SIZE_OPTION = /^(size|sizes|tamanho|taille|talla|taglia|gr(ö|o)(ß|ss)e|maat)$/i;
const ALPHA = /^(xxs|xs|s|sm|m|md|l|lg|xl|xxl|[2-5]xl|small|medium|large)$/i;
// Stores list a variant as "M", "Black / M" or "Small / White". Shopify also says which part is the size.
export function sizeOf(v) {
  const named = (v.options || []).find((o) => SIZE_OPTION.test(o.name || ''));
  if (named) return named.label;
  const parts = String(v.title || '').split(' / ').map((x) => x.trim());
  return parts.find((x) => ALPHA.test(x)) || (parts.length === 1 && v.title !== 'Default Title' ? v.title : null);
}
// Each size once, and whether any colour of it is in stock.
export function sizesOf(variants) {
  const map = new Map();
  for (const v of variants || []) if (v.size) map.set(v.size, map.get(v.size) || !!v.available);
  return [...map].map(([size, available]) => ({ size, available }));
}

const soldSizes = (chart, variants) => Object.entries(chart.sizes).filter(([size]) => (variants || []).some((v) => (v.size || v.title) === size));

export function measurementsText(chart, variants) {
  if (!chart) return null;
  const sizes = soldSizes(chart, variants);
  if (!sizes.length) return null;
  const row = ([size, m]) => `${size}: ${Object.entries(LABELS).filter(([k]) => m[k] != null).map(([k, label]) => `${label} ${m[k]}`).join(', ')}`;
  return `Garment measurements in cm, laid flat (the garment, not the body; chest is half of the full way round). ${sizes.map(row).join('. ')}. Target measurements: chest and length can each vary by up to ${chart.tolerance_cm} cm. Changes after washing are not recorded.`;
}

const NUM = '(\\d{2,3}(?:[.,]\\d{1,2})?)\\s*(cm|centimet(?:er|re)s?|in|inch(?:es)?|")?';
const toCm = (n, unit) => {
  const v = parseFloat(String(n).replace(',', '.'));
  return /^(in|inch|")/i.test(unit || '') ? v * 2.54 : v;
};
const ACROSS = "armpit to armpit|pit to pit|pit-to-pit|across the chest|across|chest width|wide|width|axila a axila|largura";
const LONG = 'long|length|comprimento';
const OWN_TOP = /\b(tee|t-?shirts?|shirts?|tops?|garment|one i (own|have|love|like)|laid flat|lay(ing)? (it )?flat|flat|camisola|pit[- ]to[- ]pit|armpit to armpit|axila a axila)\b/i;
// "My chest is 100 cm" is a body, not a garment. It is never compared with a flat garment.
const BODY = /\b(my|her|his|their) (own )?(chest|bust|body)\b|\baround (my|the) (chest|body)\b|\bo meu peito\b/i;

const near = (text, words) => {
  const after = text.match(new RegExp(`${NUM}[^\\d.;]{0,30}?\\b(?:${words})\\b`, 'i'));
  if (after) return toCm(after[1], after[2]);
  const before = text.match(new RegExp(`\\b(?:${words})\\b[^\\d.;]{0,25}?${NUM}`, 'i'));
  return before ? toCm(before[1], before[2]) : null;
};

const CANON = (x) => ({ small: 's', sm: 's', medium: 'm', md: 'm', large: 'l', lg: 'l' })[String(x).toLowerCase()] || String(x).toLowerCase();
// Of the sizes the shopper named, which are in stock and which are not.
export function namedStock(message, sizes) {
  const words = String(message || '').toLowerCase().match(/\b(xx?s|xx?l|sm|md|lg|small|medium|large|s|m|l)\b/g) || [];
  const named = (sizes || []).filter((z) => words.some((w) => CANON(w) === CANON(z.size)));
  return { inStock: named.filter((z) => z.available).map((z) => z.size), soldOut: named.filter((z) => !z.available).map((z) => z.size) };
}

// The shopper already said they are between two sizes, so asking which size they wear would not help.
const SIZE_WORD = '(?:xx?s|s|m|l|xx?l|small|medium|large|extra[- ](?:small|large))';
const BETWEEN = new RegExp('\\b(?:between|entre)\\s+(?:an?\\s+|um\\s+|o\\s+)?' + SIZE_WORD + '\\s+(?:and|or|e|ou|&)\\s+(?:an?\\s+|um\\s+|o\\s+)?' + SIZE_WORD + '\\b|\\b(?:in )?between (?:two )?sizes\\b|\\bentre (?:dois )?tamanhos\\b', 'i');
export const isBetweenSizes = (message) => BETWEEN.test(String(message || ''));

// Measuring is never the default. It is offered only when the shopper asks to be exact about the size.
export const EXACT_CHIP = 'Help me be exact';
// Is there a fit note? Checked here, so the model can never say there is none when there is. Recorded facts only.
const FIT_WORDS = /^fit\s*:|\b(true to size|runs (small|large|big)|size (up|down)|(relaxed|regular|classic|close|slim|fitted|loose|oversized|boxy)[- ](cut|fit|silhouette|shape))\b/i;
export function fitNote(p) {
  const fact = (p?.facts || []).find((f) => FIT_WORDS.test(f));
  if (fact) return fact;
  return (String(p?.description || '').match(/[^.!?]+[.!?]?/g) || []).map((x) => x.trim()).find((x) => FIT_WORDS.test(x)) || null;
}
// With no fit note, "as it is designed" means nothing, so the shopper chooses between closer and roomier.
export const fitChoices = (p) => [fitNote(p) ? 'As it is designed' : 'Closer', 'Roomier', ...(p?.measurements ? [EXACT_CHIP] : [])];
export const isFitChoice = (message) => /^\s*(as it is designed|closer|roomier)\.?\s*$/i.test(String(message || ''));
const EXACT = /\b(exact|exactly|precise|precisely|picky|certain|make (?:really |absolutely )?sure|be (?:really |absolutely |100% )?sure|(?:help me|can i|should i|want to|how (?:do|can) i) measure|exat[oa]|ter a certeza)\b/i;
const SIZE_TALK = /\b(size|sizing|fit|fits|tamanho|tamanhos)\b/i;
// "How long is the L, exactly?" asks for a number on record, not for help choosing a size.
const ASKS_NUMBER = /\b(how (?:long|wide|big|tall)|measurements?|dimensions?|length|width)\b/i;
export function wantsExactFit(message, lastShopper = '') {
  const text = String(message || '');
  if (text.trim().toLowerCase() === EXACT_CHIP.toLowerCase()) return true;
  if (ASKS_NUMBER.test(text) || !EXACT.test(text)) return false;
  return [text, lastShopper].some((t) => isBetweenSizes(t) || SIZE_TALK.test(t || ''));
}

// The advisor asked for an armpit-to-armpit number, and the reply is only that number ("53", "it's 53.5 cm", "21 in").
const ASKED = /armpit to armpit|pit to pit|axila a axila/i;
const ONLY_NUMBER = /^\W*(?:(?:it'?s|it is|about|around|roughly|it measures|i got|são|mede|cerca de)\s+)*(\d{2}(?:[.,]\d{1,2})?)\s*(cm|centimet(?:er|re)s?|in|inch(?:es)?|")?\W*$/i;

// Reads the measurements of a top the shopper owns. Returns null when it is not clearly a garment laid flat.
export function readOwnTop(message, lastAdvisor = '') {
  const text = String(message || '');
  const only = ASKED.test(lastAdvisor) && text.trim().match(ONLY_NUMBER);
  if (only) {
    const n = parseFloat(only[1].replace(',', '.'));
    // With no unit, a flat top of 14 to 31 can only be inches.
    const chest = toCm(only[1], only[2] || (n >= 14 && n <= 31 ? 'in' : 'cm'));
    return chest >= 35 && chest <= 80 ? { chest: Math.round(chest * 10) / 10, length: null } : null;
  }
  if (!OWN_TOP.test(text) || BODY.test(text)) return null;
  const chest = near(text, ACROSS);
  const length = near(text, LONG);
  // A flat adult top is about 35 to 80 cm across. More than that is probably all the way round, so it is not compared.
  if (chest == null || chest < 35 || chest > 80) return null;
  return { chest: Math.round(chest * 10) / 10, length: length != null && length >= 45 && length <= 110 && length !== chest ? Math.round(length * 10) / 10 : null };
}

export function compareOwnTop(chart, variants, own) {
  if (!chart || !own) return null;
  const sizes = soldSizes(chart, variants);
  if (!sizes.length) return null;
  const by = (key, value) => sizes.map(([size, m]) => ({ size, value: m[key], off: Math.round(Math.abs(m[key] - value) * 10) / 10 })).sort((a, b) => a.off - b.off);
  const chest = by('half_chest', own.chest);
  const widths = sizes.map(([, m]) => m.half_chest);
  if (own.chest < Math.min(...widths) - chart.tolerance_cm) return { result: 'smaller', size: sizes[0][0], own, chest };
  if (own.chest > Math.max(...widths) + chart.tolerance_cm) return { result: 'larger', size: sizes[sizes.length - 1][0], own, chest };
  // Almost as close to two sizes: say both, because each garment can vary a little.
  const two = chest[1] && chest[1].off - chest[0].off < 1 ? [chest[0], chest[1]].map((c) => c.size) : null;
  const length = own.length == null ? null : by('length', own.length)[0];
  return { result: two ? 'between' : 'closest', size: chest[0].size, sizes: two, own, chest, length };
}

export function compareText(c, variants) {
  if (!c) return '';
  const soldOut = (s) => (variants.some((v) => (v.size || v.title) === s && v.available) ? '' : ' (sold out)');
  const base = `The shopper's own top, laid flat: ${c.own.chest} cm across${c.own.length ? `, ${c.own.length} cm long` : ''}. Compared in code, so use this result and do not work it out again: `;
  if (c.result === 'smaller') return `${base}narrower than our smallest size, ${c.size} (${c.chest.find((x) => x.size === c.size).value} cm across). Say so plainly and do not promise it will match.`;
  if (c.result === 'larger') return `${base}wider than our largest size, ${c.size} (${c.chest.find((x) => x.size === c.size).value} cm across). Say so plainly and do not promise it will match.`;
  const named = (s) => `${s}${soldOut(s)} (${c.chest.find((x) => x.size === s).value} cm across, ${c.chest.find((x) => x.size === s).off} cm different)`;
  const answer = c.result === 'between' ? `between ${named(c.sizes[0])} and ${named(c.sizes[1])}. Name both sizes by their letter. Say which is narrower and which is wider, and let the shopper choose. They are too close to call, so never say that one is closer or matches better` : `the closest in width is ${named(c.size)}. Name it`;
  const lengthNote = c.length && c.length.size !== c.size && !(c.sizes || []).includes(c.length.size) ? ` Its length is closer to ${c.length.size} (${c.length.value} cm), so mention that the length will differ.` : '';
  return `${base}${answer}.${lengthNote} It compares width with a top they own. It does not prove the fit: fabric and cut differ.`;
}
