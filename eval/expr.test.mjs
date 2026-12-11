import { test } from 'node:test'; import assert from 'node:assert/strict';
import { evaluate, names } from '../src/expr.js';
import { verify, makeTwins, solve, sameAnswer } from '../src/twin.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
test('arithmetic and precedence', () => { near(evaluate('2+3*4^2/8-1'), 7); near(evaluate('-2^2'), -4); near(evaluate('2^3^2'), 512); near(evaluate('(1+2)*(3-5)'), -6); near(evaluate('1.5e3/3'), 500); });
test('variables and functions', () => { near(evaluate('sqrt(2*g*h)', { g: 9.8, h: 20 }), Math.sqrt(392)); near(evaluate('sind(30)+cosd(60)'), 1); near(evaluate('u*t+0.5*a*t^2', { u: 5, a: 2, t: 3 }), 24); assert.deepEqual(names('sqrt(2*g*h)+pi'), ['g', 'h']); });
test('rejects anything that is not a formula', () => { for (const s of ['alert(1)', 'a;b', 'x=>x', 'constructor', '2**3', 'a.b', '']) assert.throws(() => evaluate(s, {}), s); });
const good = { solvable: true, reason: '', subject: 'physics', concept: 'free fall', givens: [{ id: 'h', label: 'height', value: 20, unit: 'm', min: 5, max: 80 }, { id: 'g', label: 'gravity', value: 9.8, unit: 'm/s^2', min: 9.8, max: 9.81 }],
  steps: [{ id: 'v', label: 'speed at the ground', expr: 'sqrt(2*g*h)', unit: 'm/s', idea: 'energy conservation' }], original_answer: 19.8,
  template: 'A stone is dropped from {h} m. Find its speed at the ground.', alt_template: 'A mango falls from a branch {h} m high. How fast is it moving when it lands?',
  reverse: { hide: 'h', template: 'A stone hits the ground at {ANS} m/s. From what height was it dropped?', expr: 'ANS^2/(2*g)' } };
test('a correct structure verifies and twins are computed by code', () => {
  assert.deepEqual(verify(good), []);
  const [n, c, r] = makeTwins(good, 7);
  near(n.answer, +Math.sqrt(2 * 9.8 * n.given.h).toPrecision(4)); assert.notEqual(n.given.h, 20); assert.equal(n.given.g, 9.8);
  assert.ok(c.text.includes(String(c.given.h)) && !c.text.includes('{'));
  assert.equal(r.answer, r.given.h); assert.ok(sameAnswer(r.answer * 1.01, r.answer) && !sameAnswer(r.answer * 1.1, r.answer));
});
test('wrong structures are refused', () => {
  assert.ok(verify({ ...good, original_answer: 25 }).length);                                   // answer does not match the steps
  assert.ok(verify({ ...good, reverse: { ...good.reverse, expr: 'ANS/(2*g)' } }).length);        // reverse formula wrong
  assert.ok(verify({ ...good, steps: [{ ...good.steps[0], expr: 'sqrt(2*g*h*k)' }] }).length);   // unknown name
  assert.ok(verify({ ...good, template: 'A stone is dropped. Find its speed.' }).length);        // no placeholders
  assert.ok(verify({ ...good, solvable: false, reason: 'needs a diagram' }).length);
});

test('constants may have a fixed range, and bad draws are skipped', () => {
  assert.deepEqual(verify(good), []);   // g has min 9.8, max 9.81; a fixed constant must pass too
  assert.deepEqual(verify({ ...good, givens: [good.givens[0], { ...good.givens[1], min: 9.8, max: 9.8 }] }), []);
  const lens = { solvable: true, reason: '', subject: 'physics', concept: 'thin lens', givens: [{ id: 'u', label: 'object distance', value: 30, unit: 'cm', min: 5, max: 60 }, { id: 'f', label: 'focal length', value: 10, unit: 'cm', min: 5, max: 20 }],
    steps: [{ id: 'v', label: 'image distance', expr: '1/(1/f-1/u)', unit: 'cm', idea: 'lens formula' }], original_answer: 15, template: 'Object at {u} cm, focal length {f} cm. Find the image distance.', alt_template: 'A projector lens of focal length {f} cm has a slide {u} cm away. Where is the image?',
    reverse: { hide: 'u', template: 'Focal length {f} cm, image at {ANS} cm. Find the object distance.', expr: '1/(1/f-1/ANS)' } };
  assert.deepEqual(verify(lens), []);
  for (const seed of [1, 2, 3, 4, 5]) for (const tw of makeTwins(lens, seed)) assert.ok(Number.isFinite(tw.answer));
});

test('extra information in the question is allowed and stays in the twin', () => {
  const extra = { ...good, givens: [...good.givens, { id: 'm', label: 'mass', value: 2, unit: 'kg', min: 1, max: 5 }], template: 'A stone of mass {m} kg is dropped from {h} m. Find its speed at the ground.' };
  assert.deepEqual(verify(extra), []);
  assert.ok(/mass \d/.test(makeTwins(extra, 3)[0].text));
  assert.ok(verify({ ...good, givens: [...good.givens, { id: 'm', label: 'mass', value: 2, unit: 'kg', min: 1, max: 5 }] }).length);
});
