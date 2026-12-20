// Thin client for the Gemini API. The key comes from env.GEMINI_API_KEY (a secret) and is never logged.
import { checkSpend, track } from './usage.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

async function call(env, model, body) {
  await checkSpend(env);
  const t0 = Date.now();
  const res = await fetch(`${BASE}${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': (env.GEMINI_API_KEY || '').trim() },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(`Gemini ${model} ${res.status}: ${json?.error?.message || 'error'}`), { code: res.status === 402 ? 'no_credit' : 'model_error' });
  const parts = json?.candidates?.[0]?.content?.parts || [];
  await track(env, model, json.usageMetadata, parts.filter((p) => p.inlineData || p.inline_data).length);
  return { parts, usage: json.usageMetadata || {}, ms: Date.now() - t0, finish: json?.candidates?.[0]?.finishReason };
}

export function imagePart(base64, mime = 'image/jpeg') {
  return { inline_data: { mime_type: mime, data: base64 } };
}

// Returns parsed JSON from a text model.
// think=false turns off the model's hidden reasoning: about 1 second instead of 4 to 8 for conversation.
export async function generateJson(env, model, { system, parts, temperature = 0.6, think = true }) {
  const generationConfig = { responseMimeType: 'application/json', temperature };
  if (think === false) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  else if (typeof think === 'string') generationConfig.thinkingConfig = { thinkingLevel: think };
  const r = await call(env, model, {
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents: [{ role: 'user', parts }],
    generationConfig,
  });
  const text = r.parts.map((p) => p.text || '').join('');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    data = m ? JSON.parse(m[0]) : {};
  }
  return { data, ms: r.ms, tokens: r.usage.totalTokenCount || 0, thinking: r.usage.thoughtsTokenCount || 0, input: r.usage.promptTokenCount || 0, cached: r.usage.cachedContentTokenCount || 0 };
}

// Returns a base64 JPEG/PNG image from an image model.
export async function generateImage(env, model, { prompt, images, aspect = '3:4' }) {
  const r = await call(env, model, {
    contents: [{ role: 'user', parts: [{ text: prompt }, ...images] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect } },
  });
  const img = r.parts.find((p) => p.inlineData || p.inline_data);
  if (!img) return { image: null, ms: r.ms, finish: r.finish };
  const d = img.inlineData || img.inline_data;
  return { image: d.data, mime: d.mimeType || d.mime_type || 'image/png', ms: r.ms, tokens: r.usage.totalTokenCount || 0 };
}
