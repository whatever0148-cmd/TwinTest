# Twin Test

Answer a question you think you know. Then answer its twin: the same idea with a new surface.

Live: https://twintest-228a1.web.app

## Why I built it

I am a first-year student in Lahore. Before exams a lot of us learn solved numericals from past papers and guess papers by heart. It works until the paper changes the numbers or the story. Then you find out you knew the answer and not the question.

Twin Test checks that before the exam does. You paste a numerical, give your answer and say how sure you are. It then gives you three twins of the same question:

1. **New numbers.** Same wording, different values.
2. **New story.** Same idea and steps, a different situation.
3. **Backwards.** The answer is given and one of the original values is hidden.

If you get a twin wrong, it asks for each step in order and marks the first one you cannot do. That step is where your understanding stops. You can ask for a short explanation of that one step in English or Urdu. At the end you see how sure you said you were next to how many twins you got right.

## The part that matters: the AI never gives an answer

An AI that makes up practice questions will sometimes make up a wrong answer too, and a student cannot tell. So the model in Twin Test is not allowed to answer anything.

- The model (Gemini through Firebase AI Logic) only proposes a structure: the given values with sensible ranges, the ordered steps as formulas, two question templates and a reverse formula.
- A small program I wrote ([src/expr.js](src/expr.js)) evaluates those formulas. It is a plain parser. It does not use `eval`.
- Before any twin is shown, [src/twin.js](src/twin.js) checks the structure. The formulas must give the answer of the original question. The reverse formula must give back the hidden value. Every placeholder must be known. The formulas must work across the ranges.
- If any check fails, the question is refused with a message. No twin is shown.
- Every twin answer and every step value is computed by the program from the checked formulas.

## How it was tested

I wrote 22 problems by hand in [eval/problems.json](eval/problems.json): 20 numericals from physics, chemistry and maths, and 2 questions that are not numericals. For each numerical I also wrote the correct formula myself. The benchmark page ([spike/index.html](spike/index.html)) sends each problem to the model, runs the checks, makes twins for 3 different seeds and compares every twin answer with my own formula.

Result of the run on 11 December 2026, model `gemini-3.5-flash-lite` on the free tier ([eval/runs/2026-12-11-structure-benchmark.json](eval/runs/2026-12-11-structure-benchmark.json)):

| Measure | Result |
|---|---|
| Numerical problems accepted | 19 of 20 |
| Twin answers that matched my formula | 114 of 114 |
| Accepted problems with a wrong original answer | 0 |
| Non-numerical questions refused | 2 of 2 |
| Median time to analyse one question | 7.2 s |

The one refused numerical was a lens problem. The ranges the model chose included values where the formula divides by zero, so the check refused it.

The unit tests for the parser and the checks run with `node --test eval/expr.test.mjs` (7 tests).

## What this does not show

- It is one run on 22 problems, and I wrote both the problems and the checks. It is a small test, not a study.
- The benchmark tests whether the twins are correct. It does not test whether students learn more. No student has used Twin Test yet.
- An earlier run the same day accepted only 13 of 20. Seven were refused because my range check wrongly rejected fixed constants such as g. I fixed that check and ran it again. Both runs are described in the run file.
- It only works for numerical problems where every needed value is stated. Theory questions, proofs and questions that need a figure are refused.
- The five sample questions on the site use saved analyses from the benchmark so they start at once. One of them had its second story reworded by hand. Questions you type are analysed live.
- The free tier allows only a few requests a minute. When the limit is hit the app waits 20 seconds and tries again.
- "Same answer" means within 2 percent, so rounding does not fail you.

## Run it yourself

It is a static site with no build step.

```bash
python3 -m http.server 8792
```

Open http://localhost:8792. The sample questions work straight away. Live analysis uses Firebase AI Logic with App Check, so for your own copy put your Firebase web config and reCAPTCHA Enterprise site key in [src/firebase-config.js](src/firebase-config.js), and for localhost register an App Check debug token and put it in an untracked `local.dev.js`:

```js
export const appCheckDebugToken = "your-debug-token";
```

## Files

| Path | What |
|---|---|
| `index.html`, `src/app.js`, `src/app.css` | The app |
| `src/twin.js` | Prompt and schema for the model, the checks, twin making |
| `src/expr.js` | The formula parser |
| `src/firebase.js`, `src/firebase-config.js` | Firebase AI Logic and App Check setup |
| `eval/` | Hand-written problems, unit tests, saved sample analyses, benchmark run |
| `spike/index.html` | The benchmark page |
| `DESIGN.md` | The design direction: a marked exam sheet |

## Built with

Plain HTML, CSS and JavaScript. Firebase AI Logic (Gemini Developer API), Firebase App Check with reCAPTCHA Enterprise, Firebase Hosting. Fonts: Newsreader and Inter, both under the SIL Open Font License.

I built this with help from Claude Code, an AI coding assistant.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
