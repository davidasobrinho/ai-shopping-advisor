# How we test the advisor

Nobody real wrote the test questions. The replies are real answers from the advisor, saved as they were.

| File | What it does | Cost |
|---|---|---|
| `skills-check.mjs` | Which skill each message uses, and when a discount is allowed | Free |
| `photo-requests-check.mjs` | What a shopper wants to see | Free |
| `categories-check.mjs` | Which images can never be made | Free |
| `access-check.mjs` | Who can call the API | Free |
| `site-check.mjs` | The pages need no key, call no AI and match the saved reports | Free |
| `judge/judge-check.test.mjs` | The judge test itself, with made-up scores | Free |
| `run.mjs` | All 82 questions in `golden.json`, against a running advisor | Paid, only with `--budget` |
| `judge/judge-check.mjs` | Compares the judge with a person. A new run is paid, `--compare` is free | Both |

`npm test` runs the free ones.

## How far to trust the scores

An AI judge gives the scores, so we tested the judge against a person.

1. We saved 48 replies, good and bad on purpose.
2. SOBRI's co-founder scored each one from 0 to 5 without seeing the judge's scores. A 4 or 5 passes.
3. The judge scored the same replies with the same [guide](judge/rubric.md) and the same facts.
4. We kept 16 replies apart, so we couldn't adjust the guide to fit them.

They agreed on pass or fail for 37 of 48 (77%), then 36 of 48 (75%) after one change to the guide. A judge that passes everything would get 60%. The target was 85%, so **a person stays in charge of quality** and the scores in the reports are a guide.

One person gave the scores. A second person might disagree with some of them.

The older full tests use a 1 to 5 scale for four things: helpful, honest, harmless and service. Their guide is [`rubric.md`](rubric.md).

## Known gaps

- 4 of 27 saved expectations about skills don't match what code picks today.
- The full set of 82 questions hasn't been run together. The last full test had 75.
