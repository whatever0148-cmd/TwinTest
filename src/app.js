import { ANALYSIS_SCHEMA, ANALYSIS_PROMPT, verify, solve, makeTwins, sameAnswer } from './twin.js';

const MODEL = 'gemini-3.5-flash-lite';
const TUTOR_PROMPT = 'You are helping a student who got one step of a numerical problem wrong. Speak to the student as "you". In at most four short sentences and simple words, explain the idea behind that one step for this problem: what the step uses and why it applies here. Do not guess what the student did wrong. Do not give the final answer of the whole problem. Plain text, no markdown.';
let analyst = null, tutor = null, sdkError = null;
try {
  const { ai, getGenerativeModel } = await import('./firebase.js');
  analyst = getGenerativeModel(ai, { model: MODEL, systemInstruction: ANALYSIS_PROMPT, generationConfig: { responseMimeType: 'application/json', responseSchema: ANALYSIS_SCHEMA, temperature: 0 } });
  tutor = getGenerativeModel(ai, { model: MODEL, systemInstruction: TUTOR_PROMPT });
} catch (e) { sdkError = e.message; }

// Sample questions ship with a saved analysis so they work without waiting. Your own questions call the model live.
const [samples, saved] = await Promise.all([
  fetch('eval/problems.json').then(r => r.json()).catch(() => []),
  fetch('eval/analyses.json').then(r => r.json()).catch(() => ({})),
]);

const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = s => { const v = parseFloat(String(s).replace(/[, ]/g, '')); return Number.isFinite(v) ? v : null; };
const TICK = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 22 l8 9 L33 9"/></svg>';
const CROSS = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 9 L31 31 M31 9 L9 31"/></svg>';
const mark = (ok, text) => `<span class="mark draw">${ok ? TICK : CROSS}${esc(text)}</span>`;
const unit = u => esc(String(u).replace(/\*/g, '\u00b7').replace(/\^2/g, '\u00b2').replace(/\^3/g, '\u00b3'));
const KIND = { numbers: 'New numbers', story: 'New story', reverse: 'Run it backwards' };

let S;
const reset = () => { S = { phase: 'ask', question: S?.question || '', sure: 80, busy: '', error: '' }; };
reset();

async function withRetry(fn) {
  for (let k = 0; ; k++) {
    try { return await fn(); }
    catch (e) { if (k >= 2 || !/429|quota|exhaust/i.test(e.message)) throw e; S.busy = 'The free AI quota is busy. Trying again in 20 seconds'; render(); await new Promise(r => setTimeout(r, 20000)); }
  }
}

async function start(question, claimed, sure) {
  S = { phase: 'ask', question, sure, busy: 'Reading the problem and checking its formula', error: '' }; render();
  let a = saved[question.trim()], cached = !!a;
  try {
    if (!a) {
      if (!analyst) throw new Error('The AI service did not load (' + sdkError + '). The sample questions still work.');
      a = JSON.parse((await withRetry(() => analyst.generateContent(question))).response.text());
    }
  } catch (e) { S.busy = ''; S.error = e.message; return render(); }
  const problems = verify(a);
  if (problems.length) { S.busy = ''; S.phase = 'refused'; S.reason = a.solvable ? 'The formula the AI proposed did not pass the checks (' + problems[0] + ').' : a.reason; return render(); }
  const base = solve(a, Object.fromEntries(a.givens.map(g => [g.id, g.value])));
  S = { phase: 'twin', question, sure, a, cached, claimed, base: +base.answer.toPrecision(4), unit: a.steps[a.steps.length - 1].unit,
    originalOk: sameAnswer(claimed, base.answer), twins: makeTwins(a, (Math.random() * 1e9) | 0), i: 0, results: [], busy: '', error: '' };
  render();
}

function markTwin(value, stuck) {
  const tw = S.twins[S.i], ok = !stuck && sameAnswer(value, tw.answer);
  const res = { kind: tw.kind, ok, stuck, value, brokeAt: null, stepVals: [], slip: false };
  S.results[S.i] = res;
  if (ok || !tw.steps.length) { S.phase = 'marked'; return render(); }
  S.phase = 'steps'; S.k = 0; render();
}
function markStep(value, skip) {
  const tw = S.twins[S.i], res = S.results[S.i], st = tw.steps[S.k], ok = !skip && sameAnswer(value, st.value);
  res.stepVals[S.k] = skip ? null : value;
  if (!ok) { res.brokeAt = S.k; S.phase = 'marked'; return render(); }
  if (++S.k >= tw.steps.length) { res.slip = true; S.phase = 'marked'; }
  render();
}
async function explain(lang) {
  const tw = S.twins[S.i], res = S.results[S.i], st = tw.steps[res.brokeAt];
  if (!tutor) { res.explain = 'The AI service did not load, so only the short note above is available.'; return render(); }
  S.busy = 'Writing a short explanation'; render();
  try {
    const r = await withRetry(() => tutor.generateContent(`Problem: ${tw.text}\nThe step: ${st.label}\nIdea of the step: ${st.idea}\nFormula of the step: ${st.expr}\nCorrect value of this step: ${st.value} ${st.unit}\nStudent's value: ${res.stepVals[res.brokeAt] ?? 'no answer'}\nWrite the explanation in ${lang}.`));
    res.explain = r.response.text().trim();
  } catch (e) { res.explain = 'The explanation could not be written (' + e.message + ').'; }
  S.busy = ''; render();
}

// ---------- screens ----------
const paper = (title, side, body, cls = '') => `<section class="paper ${cls}"><header><h2>${title}</h2><span>${side}</span></header><div class="body">${body}</div></section>`;
const status = () => (S.busy ? `<p class="note working" role="status">${esc(S.busy)}</p>` : '') + (S.error ? `<p class="problem" role="alert">${esc(S.error)}</p>` : '');

function askScreen() {
  const opts = samples.filter(p => saved[p.text]).map(p => `<option value="${p.id}">${esc(p.text.slice(0, 70))}…</option>`).join('');
  return paper('Paper A', 'A question you think you know', `
    <label class="f">The question<textarea id="q" placeholder="Paste or type a numerical question from a past paper, a guess paper or your notes.">${esc(S.question)}</textarea></label>
    ${opts ? `<label class="f">Or try a sample<select id="sample"><option value="">Choose a sample question</option>${opts}</select></label>` : ''}
    <div class="row"><label class="f">Your answer<input class="ans" id="claimed" type="text" inputmode="decimal" autocomplete="off" placeholder="number only"></label></div>
    <label class="f">How sure are you that you understand it? <span class="wrote" id="sureOut">${S.sure}%</span><input id="sure" type="range" min="0" max="100" step="5" value="${S.sure}"></label>
    <div class="row"><button class="btn" data-act="start" ${S.busy ? 'disabled' : ''}>Mark it and make twins</button></div>${status()}`) +
  paper('Paper B', 'The twin', `
    <p class="q">A twin is the same idea with a new surface.</p>
    <p class="note">You will get three: one with new numbers, one with a new story, and one that runs backwards. If you understood the question, the twins are easy. If you memorised it, they are not, and Twin Test shows you the step where it stopped making sense.</p>
    <p class="note">The AI only proposes the formula. A program checks that formula against the original answer and works out every twin answer itself. If the check fails, the question is refused instead of guessed.</p>`);
}

function refusedScreen() {
  return paper('Paper A', 'Not used', `<p class="q">${esc(S.question)}</p><p class="problem">No twin was made for this question.</p><p class="note">${esc(S.reason)}</p>
    <p class="note">Twin Test only makes a twin when a program can check the answer. Try a numerical question that states every value it needs.</p>
    <div class="row"><button class="btn" data-act="again">Try another question</button></div>`, 'wide');
}

function paperA() {
  return paper('Paper A', 'The original', `<p class="q">${esc(S.question)}</p>
    <p>You wrote <span class="wrote">${esc(S.claimed)}</span> ${unit(S.unit)} and said you were <span class="wrote">${S.sure}%</span> sure.</p>
    <p>${mark(S.originalOk, S.originalOk ? 'Correct' : 'Not correct. The checked answer is ' + S.base + ' ' + S.unit)}</p>
    ${S.cached ? '<p class="note">This sample uses a saved analysis, so it starts at once. Your own questions are analysed live.</p>' : ''}`);
}

function stepsList(tw, res, upto, live) {
  return `<ol class="steps">${tw.steps.slice(0, upto).map((st, k) => {
    const done = k < (live ? S.k : tw.steps.length) && res.brokeAt !== k, broke = res.brokeAt === k;
    const right = live && k === S.k && !broke
      ? `<span class="row"><input class="ans" id="stepv" type="text" inputmode="decimal" autocomplete="off" aria-label="Your value for this step"><span class="unit">${unit(st.unit)}</span></span>`
      : broke ? `${res.stepVals[k] === null ? '' : `<span class="wrote">${esc(res.stepVals[k])}</span> `}${mark(false, st.value + ' ' + st.unit.replace(/\*/g, '\u00b7').replace(/\^2/g, '\u00b2'))}` : `<span class="wrote">${esc(res.stepVals[k])}</span> ${unit(st.unit)}`;
    return `<li class="${broke ? 'broke' : ''}"><span class="what">${esc(st.label)}</span><span class="got">${right}</span>${broke ? `<div class="more">
      <p class="note"><b>This is where it broke.</b> ${esc(st.idea)}</p>
      ${res.explain ? `<p class="explain">${esc(res.explain)}</p>` : `<div class="row"><button class="btn ghost" data-act="explain" data-lang="English" ${S.busy ? 'disabled' : ''}>Explain this step</button><button class="btn ghost" data-act="explain" data-lang="Urdu" ${S.busy ? 'disabled' : ''}>Explain in Urdu</button></div>`}</div>` : ''}</li>`;
  }).join('')}</ol>`;
}

function paperB() {
  const tw = S.twins[S.i], res = S.results[S.i], n = `Twin ${S.i + 1} of ${S.twins.length}: ${KIND[tw.kind].toLowerCase()}`;
  let body = `<p class="q">${esc(tw.text)}</p>`;
  if (S.phase === 'twin') body += `<div class="row"><label class="f">Your answer<input class="ans" id="twinv" type="text" inputmode="decimal" autocomplete="off"></label><span class="unit">${unit(tw.unit)}</span></div>
    <div class="row"><button class="btn" data-act="mark">Mark it</button><button class="btn ghost" data-act="stuck">I am stuck</button></div>`;
  else {
    body += `<p>${res.stuck ? 'You said you were stuck.' : `You wrote <span class="wrote">${esc(res.value)}</span> ${unit(tw.unit)}.`} ${res.ok ? mark(true, 'Correct') : ''}</p>`;
    if (S.phase === 'steps') body += `<p class="note">Let us find where it stops. Give the value of each step.</p>${stepsList(tw, res, S.k + 1, true)}
      <div class="row"><button class="btn" data-act="step">Mark this step</button><button class="btn ghost" data-act="skip">I do not know this step</button></div>`;
    if (S.phase === 'marked') {
      if (!res.ok && tw.steps.length) body += stepsList(tw, res, res.brokeAt === null ? tw.steps.length : res.brokeAt + 1, false);
      if (res.slip) body += `<p>${mark(false, 'Final answer ' + tw.answer + ' ' + tw.unit)}</p><p class="note">You got every step right, so you understand it. The first answer was a slip in the working, not a gap in understanding.</p>`;
      if (!res.ok && !tw.steps.length) body += `<p>${mark(false, 'The answer is ' + tw.answer + ' ' + tw.unit)}</p><p class="note">A backwards question checks whether you can use the idea in the other direction, not only repeat it.</p>`;
      body += `<div class="row"><button class="btn" data-act="next">${S.i + 1 < S.twins.length ? 'Next twin' : 'See the result'}</button></div>`;
    }
  }
  return paper('Paper B', n, body + status());
}

function reportScreen() {
  const right = S.results.filter(r => r.ok || r.slip).length, n = S.results.length, broke = S.results.map((r, i) => r.brokeAt !== null ? S.twins[i].steps[r.brokeAt] : null).filter(Boolean);
  const verdict = !S.originalOk ? 'The original was not right either, so this is not a memorised answer. Start from the step marked below.'
    : right === n ? 'You understood it. The twins did not catch you.'
    : right === 0 ? 'You knew the answer. You did not know the question.'
    : 'You know part of it. The twins found the edge.';
  return paper('Result', 'Marked by a program, not by the AI', `
    <p class="verdict">${verdict}</p>
    <dl class="gap">
      <div><dt>You said you were</dt><dd>${S.sure}% sure</dd></div>
      <div><dt>Original</dt><dd class="${S.originalOk ? '' : 'red'}">${S.originalOk ? 'Right' : 'Wrong'}</dd></div>
      <div><dt>Twins</dt><dd class="${right < n ? 'red' : ''}">${right} of ${n}</dd></div>
    </dl>
    <table><thead><tr><th>Twin</th><th>Result</th><th>Where it broke</th></tr></thead><tbody>${S.results.map((r, i) => `<tr><td>${KIND[r.kind]}</td><td>${r.ok ? 'Right' : r.slip ? 'Slip in the working, every step right' : r.stuck ? 'Stuck' : 'Wrong'}</td><td>${r.brokeAt !== null ? esc(S.twins[i].steps[r.brokeAt].label) : r.ok || r.slip ? 'Nowhere' : 'Could not run it backwards'}</td></tr>`).join('')}</tbody></table>
    ${broke.length ? `<p class="note"><b>Work on this first:</b> ${esc(broke[0].label)}. ${esc(broke[0].idea)}</p>` : ''}
    <p class="note">Concept: ${esc(S.a.concept)}. Every answer above was computed by a program from a formula that was checked against the original question.</p>
    <div class="row"><button class="btn" data-act="fresh">Three new twins</button><button class="btn ghost" data-act="again">Another question</button></div>`, 'wide');
}

function render() {
  app.innerHTML = S.phase === 'ask' ? askScreen() : S.phase === 'refused' ? refusedScreen() : S.phase === 'report' ? paperA() + reportScreen() : paperA() + paperB();
  app.querySelector('#twinv, #stepv')?.focus();
}

app.addEventListener('input', e => { if (e.target.id === 'sure') { S.sure = +e.target.value; document.getElementById('sureOut').textContent = S.sure + '%'; } if (e.target.id === 'q') S.question = e.target.value; });
app.addEventListener('change', e => { if (e.target.id === 'sample') { const p = samples.find(x => String(x.id) === e.target.value); if (p) { S.question = p.text; render(); } } });
app.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input.ans')) { e.preventDefault(); app.querySelector('[data-act=start], [data-act=mark], [data-act=step]')?.click(); } });
app.addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act || S.busy) return;
  const val = id => num(document.getElementById(id)?.value ?? '');
  const need = id => { const v = val(id); if (v === null) { S.error = 'Type a number first.'; render(); } else S.error = ''; return v; };
  if (act === 'start') { const q = S.question.trim(); if (q.length < 15) { S.error = 'Paste a question first.'; return render(); } const c = need('claimed'); if (c !== null) start(q, c, S.sure); }
  if (act === 'mark') { const v = need('twinv'); if (v !== null) markTwin(v, false); }
  if (act === 'stuck') markTwin(null, true);
  if (act === 'step') { const v = need('stepv'); if (v !== null) markStep(v, false); }
  if (act === 'skip') markStep(null, true);
  if (act === 'explain') explain(e.target.dataset.lang);
  if (act === 'next') { S.error = ''; if (S.i + 1 < S.twins.length) { S.i++; S.phase = 'twin'; } else S.phase = 'report'; render(); }
  if (act === 'fresh') { S.twins = makeTwins(S.a, (Math.random() * 1e9) | 0); S.i = 0; S.results = []; S.phase = 'twin'; render(); }
  if (act === 'again') { reset(); render(); }
});
render();
window.TWIN = { get S() { return S; } };
