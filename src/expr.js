// Small safe evaluator for formulas like "sqrt(2*g*h)" or "u*t + 0.5*a*t^2". No eval, no globals.
const FN = { sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log10: Math.log10,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sind: x => Math.sin(x * Math.PI / 180), cosd: x => Math.cos(x * Math.PI / 180), tand: x => Math.tan(x * Math.PI / 180),
  asind: x => Math.asin(x) * 180 / Math.PI, acosd: x => Math.acos(x) * 180 / Math.PI, atand: x => Math.atan(x) * 180 / Math.PI };
const CONST = { pi: Math.PI };

export function evaluate(src, vars = {}) {
  const tok = String(src).match(/\s*(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+|[A-Za-z_][A-Za-z0-9_]*|[-+*/^(),])/g);
  if (!tok || tok.join('').replace(/\s/g, '') !== String(src).replace(/\s/g, '')) throw new Error('bad formula: ' + src);
  const t = tok.map(s => s.trim()); let i = 0;
  const peek = () => t[i], next = () => t[i++];
  const expect = s => { if (next() !== s) throw new Error('expected ' + s + ' in ' + src); };
  function atom() {
    const x = next();
    if (x === undefined) throw new Error('unexpected end: ' + src);
    if (x === '(') { const v = sum(); expect(')'); return v; }
    if (x === '-') return -power();
    if (x === '+') return power();
    if (/^[\d.]/.test(x)) return parseFloat(x);
    if (peek() === '(') { if (!Object.hasOwn(FN, x)) throw new Error('unknown function ' + x); next(); const v = sum(); expect(')'); return FN[x](v); }
    if (Object.hasOwn(vars, x)) return vars[x];
    if (Object.hasOwn(CONST, x)) return CONST[x];
    throw new Error('unknown name ' + x);
  }
  function power() { const b = atom(); if (peek() === '^') { next(); return Math.pow(b, power()); } return b; }
  function product() { let v = power(); while (peek() === '*' || peek() === '/') v = next() === '*' ? v * power() : v / power(); return v; }
  function sum() { let v = product(); while (peek() === '+' || peek() === '-') v = next() === '+' ? v + product() : v - product(); return v; }
  const v = sum();
  if (i !== t.length) throw new Error('trailing input in ' + src);
  return v;
}
export const names = src => [...new Set((String(src).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []).filter(n => !Object.hasOwn(FN, n) && !Object.hasOwn(CONST, n)))];
