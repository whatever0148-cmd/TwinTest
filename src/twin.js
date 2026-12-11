// Twin Test core. The model proposes a structure for a numerical problem. Code checks it and computes every answer.
import { evaluate, names } from './expr.js';

export const ANALYSIS_SCHEMA = { type: 'object', properties: {
  solvable: { type: 'boolean' }, reason: { type: 'string' },
  subject: { type: 'string' }, concept: { type: 'string' },
  givens: { type: 'array', items: { type: 'object', properties: {
    id: { type: 'string' }, label: { type: 'string' }, value: { type: 'number' }, unit: { type: 'string' },
    min: { type: 'number' }, max: { type: 'number' } }, required: ['id', 'label', 'value', 'unit', 'min', 'max'] } },
  steps: { type: 'array', items: { type: 'object', properties: {
    id: { type: 'string' }, label: { type: 'string' }, expr: { type: 'string' }, unit: { type: 'string' }, idea: { type: 'string' } },
    required: ['id', 'label', 'expr', 'unit', 'idea'] } },
  original_answer: { type: 'number' },
  template: { type: 'string' }, alt_template: { type: 'string' },
  reverse: { type: 'object', properties: { hide: { type: 'string' }, template: { type: 'string' }, expr: { type: 'string' } }, required: ['hide', 'template', 'expr'] },
}, required: ['solvable', 'reason', 'subject', 'concept', 'givens', 'steps', 'original_answer', 'template', 'alt_template', 'reverse'] };

export const ANALYSIS_PROMPT = `You prepare a numerical school or first-year university problem (physics, chemistry, maths) so a program can check it.
Return JSON only.
- solvable: false if the problem is not numerical, is ambiguous, or needs a diagram. Then give reason and leave the rest minimal.
- givens: every number the solver needs. id is a short variable name (letters, digits, underscore). value is the number in the unit written in the problem. Physical constants the solver must supply (g = 9.8, R, c) are givens too. min and max are a sensible range for making a new version of the problem (same unit, physically reasonable, the problem stays valid).
- steps: the solution as an ordered list. Each step has an id, a label saying what is found, and expr: a formula using ONLY given ids, earlier step ids, numbers, + - * / ^ ( ) and the functions sqrt abs exp ln log10 sin cos tan asin acos atan (radians) and sind cosd tand asind acosd atand (degrees). Break the solution into the small steps a student would write on paper, one quantity per step, and include unit conversions as explicit steps. idea is one short sentence saying which principle the step uses. The LAST step is the final answer in the unit the problem asks for.
- original_answer: the final answer for the original numbers.
- template: the original problem text with every given value replaced by its id in curly braces, like {m}. Do not include constants the problem did not state. Keep the wording.
- alt_template: a NEW problem with a different real-world story that needs exactly the same givens and the same steps, also with {id} placeholders for every given the story states. A student who only memorised the original wording should not recognise it. Choose a story in which every value inside the min to max ranges is realistic (do not put a 3 kg person or a 500 kg ball in it). Use plain school English.
- reverse: choose one given that is stated in the problem (hide). template: a problem that states the other givens with {id} placeholders and states the final answer as {ANS}, and asks for the hidden quantity. expr: the formula for the hidden given using other given ids and ANS.`;

const close = (a, b, tol = 0.01) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-9);

// Runs the steps. Returns { values: {id: number}, answer }.
export function solve(a, given) {
  const env = { ...given }, values = {};
  for (const s of a.steps) { const v = evaluate(s.expr, env); if (!Number.isFinite(v)) throw new Error('step ' + s.id + ' is not a number'); env[s.id] = values[s.id] = v; }
  return { values, answer: values[a.steps[a.steps.length - 1].id] };
}

// Returns a list of problems. Empty list means the structure passed every check.
export function verify(a) {
  const bad = [];
  if (!a.solvable) return ['model says not solvable: ' + a.reason];
  if (!a.givens.length || !a.steps.length) return ['no givens or steps'];
  const ids = a.givens.map(g => g.id), given = Object.fromEntries(a.givens.map(g => [g.id, g.value]));
  if (new Set([...ids, ...a.steps.map(s => s.id)]).size !== ids.length + a.steps.length) bad.push('duplicate ids');
  let base;
  try { base = solve(a, given); } catch (e) { return [...bad, e.message]; }
  if (!close(base.answer, a.original_answer)) bad.push(`steps give ${base.answer}, model answer is ${a.original_answer}`);
  for (const [k, tpl] of [['template', a.template], ['alt_template', a.alt_template]]) {
    const ph = (tpl.match(/\{(\w+)\}/g) || []).map(s => s.slice(1, -1));
    for (const p of ph) if (!ids.includes(p)) bad.push(`${k} uses unknown {${p}}`);
    if (!ph.length) bad.push(k + ' has no placeholders');
  }
  const used = new Set(a.steps.flatMap(s => names(s.expr)));
  // A given the steps never use is allowed only if the question states it: that is extra information, and it stays in the twin.
  for (const g of a.givens) { if (!used.has(g.id) && !a.template.includes('{' + g.id + '}')) bad.push('given ' + g.id + ' is neither used nor stated'); if (!(g.min <= g.value && g.value <= g.max)) bad.push('range of ' + g.id + ' does not hold its value'); }
  // Reverse check: the reverse formula must give back the hidden value from the answer.
  if (!ids.includes(a.reverse.hide)) bad.push('reverse hides unknown ' + a.reverse.hide);
  else try {
    const back = evaluate(a.reverse.expr, { ...given, ANS: base.answer, [a.reverse.hide]: NaN });
    if (!close(back, given[a.reverse.hide])) bad.push(`reverse formula gives ${back}, should be ${given[a.reverse.hide]}`);
    if (!/\{ANS\}/.test(a.reverse.template) || a.reverse.template.includes('{' + a.reverse.hide + '}')) bad.push('reverse template must state {ANS} and not the hidden value');
  } catch (e) { bad.push('reverse: ' + e.message); }
  // The steps must stay finite across the stated ranges.
  if (!bad.length) { let ok = 0; for (let k = 0; k < 20; k++) { try { solve(a, sample(a, mulberry(k + 1))); ok++; } catch {} } if (ok < 15) bad.push('steps fail for most values inside the stated ranges'); }
  if (!bad.length && a.givens.every(g => g.min === g.max || !a.template.includes('{' + g.id + '}'))) bad.push('nothing can be varied');
  return bad;
}

export function mulberry(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const sig = v => { const m = String(v).replace(/^-?0*\.?0*/, '').replace('.', '').replace(/e.*/, ''); return Math.max(1, Math.min(m.replace(/0+$/, '').length || 1, 4)); };
const decimals = v => (String(v).split('.')[1] || '').length;

// New given values inside each range, keeping the look of the original number. Constants (not in the template) stay fixed.
export function sample(a, rnd) {
  const shown = new Set((a.template.match(/\{(\w+)\}/g) || []).map(s => s.slice(1, -1)));
  const out = {};
  for (const g of a.givens) {
    if (!shown.has(g.id)) { out[g.id] = g.value; continue; }
    let v = g.value, d = decimals(g.value);
    for (let k = 0; k < 30 && close(v, g.value, 0.05); k++) {
      v = g.min + rnd() * (g.max - g.min);
      v = d ? +v.toFixed(d) : Number.isInteger(g.value) ? Math.round(v) : +v.toPrecision(sig(g.value));
      if (d === 0 && Number.isInteger(g.value) && Math.abs(g.value) >= 10) { const p = Math.pow(10, Math.max(0, String(Math.round(Math.abs(g.value))).length - sig(g.value) - 0)); v = Math.round(v / p) * p; }
      v = Math.min(g.max, Math.max(g.min, v));
    }
    out[g.id] = v;
  }
  return out;
}
const fill = (tpl, vals) => tpl.replace(/\{(\w+)\}/g, (m, k) => k in vals ? String(vals[k]) : m);
const round = v => +v.toPrecision(4);

// Three twins of a verified problem. Every answer is computed by code.
export function makeTwins(a, seed = 1) {
  const rnd = mulberry(seed);
  // A sample can land on a value where the formula breaks (object at the focal point). Draw again.
  const draw = () => { for (let k = 0; k < 50; k++) { const g = sample(a, rnd); try { solve(a, g); return g; } catch {} } throw new Error('no valid values found'); };
  const mk = (kind, tpl, given) => { const s = solve(a, given); return { kind, text: fill(tpl, given), given, steps: a.steps.map(st => ({ ...st, value: round(s.values[st.id]) })), answer: round(s.answer), unit: a.steps[a.steps.length - 1].unit }; };
  const n = mk('numbers', a.template, draw()), c = mk('story', a.alt_template, draw());
  const rg = draw(), rs = solve(a, rg), hide = a.givens.find(g => g.id === a.reverse.hide);
  const r = { kind: 'reverse', text: fill(a.reverse.template, { ...rg, ANS: round(rs.answer) }), given: rg, steps: [], answer: rg[hide.id], unit: hide.unit };
  return [n, c, r];
}
export const sameAnswer = (student, correct) => close(student, correct, 0.02);
