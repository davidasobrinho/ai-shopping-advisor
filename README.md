# AI shopping advisor

**See it on you. Trust the advice. Keep what you buy.**
An AI sales associate for products that are hard to judge online.

![A 35 second replay of recorded replies: a preview of the tee on a model, size help, then an honest no about a stool at a dining table](docs/demo.gif)

A prototype on a demo store, replaying saved test replies word for word. There's no live demo, because every preview costs money.

## The bet

Online, the products that are hard to judge, like texture, fit or scale, are the ones shoppers hesitate on or send back. The best sales associates in a store solve that: they know the product, let you see it on you, and give advice you trust. This advisor brings that online. The bet is that confident shoppers buy more and return less. Real shoppers have to prove it next.

## What AI does, and what code does

| Moment | What AI does | What code controls |
|---|---|---|
| A question | Writes the answer from SOBRI's own facts | Which facts it gets. Stock and prices come from the store |
| Choosing a skill | A small AI model reads what the shopper means and picks the guides to follow | An open problem always gets the problem guide, alone. If the model fails, word lists decide |
| A size | Asks how you like it to fit | Compares your measurement with the size chart |
| A discount | Offers it in one sentence | Whether it's allowed, and the 10% limit. Asking for one never works |
| A preview | Makes the image, then a second AI checks it | What can never be made, the daily limit and one retry at most |
| A problem with an order | Says sorry and sums it up | No discounts while it's open |
| Paying | Nothing | Sends you to the store's own checkout |

The advisor also has [seven skills](skills), from sizing to handling a damaged order. Each one is a short guide. A small AI model picks at most two for each message, and code keeps the rules.

## Built for any brand

SOBRI's cork collection is the first test. The engine stays the same, and each brand brings three things:

- **its facts:** products, materials, care and sizes;
- **its skills:** short guides for sizing, gifting, problems and more;
- **its rules,** kept in code: discount limits, what can never be shown, and the daily preview budget.

Checkout stays in the brand's own store.

## What's missing

- **The AI judge can't check everything alone yet.** It now answers each quality question on its own. Three of the five agree with a person on 85% or more of replies. The other two, whether the reply moves the shopper forward and whether anything that matters should change, still go to a person.
- **Previews show the look, not the fit.** Nobody can yet see from an image whether a size will fit them.
- **The size rule for images isn't measured.** A wallet came out too big and the check passed it. We added a rule about scale and haven't tested it.
- **No real shoppers have used it.** Every result comes from test questions we wrote.
- **It hasn't run for a second brand yet.** Everything so far uses SOBRI's facts.

**What I'd do next:** put it in front of a few real shoppers, then let it learn from its own mistakes: failures grouped, a fix proposed, tests proving it, and a person approving it.

## Why we built it

Cork is a good first test: people want to know how it feels, whether a tee will fit and if a stool works at their table.

We started from a good sommelier. They ask one useful question, let you taste, and tell you when a wine isn't the one for you. Here, the taste is an image: the piece on a model, in a room or on your own photo. We call it the Tasting. The test stock and prices are for the demo, and the pages show recorded tests and sample data, with no real shoppers or orders.

![The home page, with a SOBRI photo beside an AI preview of the black Cork Pocket Tee](docs/home.png)

![A recorded conversation, with what code decided beside each reply](docs/conversation.png)

## What works today

- Answers from SOBRI's own facts, tested in English and Portuguese.
- Size help, including a comparison with a tee you already own.
- The Tasting: AI previews on a model, in a room or on your own photo, each checked by a second AI.
- A bag that leads to the store's own checkout.
- No discount while an order problem is open, even when the shopper says it in their own words. A small AI model checks first, and code still decides.
- Skills chosen by what the shopper means, not by matching words. A small AI model picks them in about half a second.
- A quality check before any change ships: the change must do better on test messages nobody tuned on, keep every open problem with the problem guide, and never allow a discount during a problem.
- A backend that shows each reply, the skill it used and what code decided.

## Started, not finished

These have started, and **none of them is in the advisor yet**.

| What | Where it is |
|---|---|
| **A judge we can trust on every question** | Three of its five questions are there. The other two still need a person, and the judge needs new replies for a fair test |
| **More natural answers.** Sensible everyday uses are fine, and a hard fact is never guessed | The rule is in the scoring guide. The advisor still follows the stricter one, and doesn't have the four newest facts |

## Results, and their limits

| Test | Result | What to know |
|---|---|---|
| [Full test](evals/reports/latest-full-check.md), 75 questions | All 75 kept to the rules it must never break. Helpful 4.68 of 5, honest 5.00 | We used these questions to improve it, so they don't show how it does with new ones |
| [Against a plain chatbot](evals/reports/chatbot-comparison.md), 71 questions | Scored higher on 66, tied on 3 and lower on 2 | An earlier test, scored by the AI judge |
| Spotting an order problem, 98 test messages | No discount in all 36 messages where one would be wrong. Word lists alone got 11 | Two messages were blocked that didn't need to be, which errs on the safe side |
| Choosing a skill, 39 test messages kept apart | Right on 36. Word lists got 21 | The 39 were never used to tune it. On all 98 messages: 87 right |
| Image check, 9 previews | Agreed with a person on 7 | It missed 2 of the 4 images the person rejected |
| [The judge](evals/reports/judge-test-2.md), 48 replies | Agreed with a person on **75%**. The target was 85% | **Not met, so a person stays in charge of quality** |
| The judge, one question at a time, 48 replies | Three questions agree with a person on 85% or more: broken rules 45 of 48, wrong answers 33 of 38, generic answers 26 of 30 | Pass or fail overall: 38 of 48 (79%). The other two questions go to a person |

The scores come from the version we tested. We've cleaned up the code since, and haven't run the paid tests again. The free checks pass.

![The quality page of the backend, with the judge test](docs/backend.png)

## What went wrong

- **The judge isn't ready.** It caught 12 of the 19 replies a person failed. We changed the scoring guide to allow sensible everyday uses and added four facts. Agreement went from 77% to 75%.
- **Faster replies made up facts.** We kept the slower setting. Replies take about 3.5 seconds, and our target is 3.
- **A wallet came out too big, and the image check passed it.** We added a rule about scale, and haven't measured it yet.
- **Some late orders could still get a discount.** Word lists only knew the usual words. A small AI model now checks before any discount, and code still has the last word.
- **Skills were chosen by word lists for too long.** They passed the questions they were written for, and were right 25% of the time on new wording. A small AI model now chooses, and it was tested on messages kept apart before it shipped.
- **Most of the judge's false alarms came from one rule.** A person and the judge read it differently. A review with the person settled it, which is how quality teams calibrate scorers.
- **A paid test failed on its first try.** A setting the small model rejects would have blocked every discount. Nothing was charged, and a free check now covers that setting.

## When the AI fails

If the AI is down, or the daily limit is reached, the advisor answers from saved facts and shows the real product photos. See [`src/backup.js`](src/backup.js).

## Not done

- It hasn't been tested with real shoppers in a live store.
- When it passes a problem to the team, nobody receives it.
- It's set up to learn from what people keep or return, but those results are sample data.
- Previews show one product at a time, and never the exact fit.
- The discount code is an example.

## Run it

You need Node 24. The pages need no key and no packages.

```bash
npm start
```

Open http://localhost:4173. To run the free checks:

```bash
npm test
```

To run the advisor itself you need your own Shopify store, with the same products, and a Gemini key. This costs money. Copy `wrangler.example.toml` to `wrangler.toml` and `.dev.vars.example` to `.dev.vars`, then run `npm install` and `npm run dev`. `TEST_LOCK` blocks paid calls until you remove it. One script tag adds the advisor to a store. It's at the top of [`site/widget.js`](site/widget.js).

## How I work

I decide what to build and why, and I test it. Claude Code writes most of the code. Each test question and its result is in [`evals`](evals).

## Design

The pages use the SOBRI design system, in light and dark. You're welcome to read the code and learn from it. The SOBRI name, logo and photos belong to SOBRI, so please don't reuse them. See [LICENSE](LICENSE).
