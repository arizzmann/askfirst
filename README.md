# AskFirst

**A brief the client has agreed to.**
Team Deuce · BuildWithBold final round

Live: https://askfirst-deuce.pages.dev/
Repository: https://github.com/arizzmann/askfirst

AskFirst turns a vague client request into a clear, editable project brief.
The freelancer pastes the original request, AskFirst checks it against 12 project
decisions, generates at most seven accept-or-correct questions, parses the client's
reply, and produces a brief where settled items are only those the client stated
or explicitly approved.

Core rule: **nothing is confirmed unless the client said it or agreed to it.
Silence is never approval. Zero false confirmations is release-blocking.**

## Run it

Static site, no build step, no sign-in, no API keys.

```sh
cd askfirst
python3 -m http.server 8000
# open http://localhost:8000
```

Or open `index.html` directly in a browser. Deploy by uploading
`index.html`, `style.css`, `engine.js`, `app.js`, `logo.png`, `mark.svg` and `lockup.svg` to any static host
(Cloudflare Pages, Netlify, Vercel, GitHub Pages).

## Test it

```sh
node tests/askfirst.test.mjs
```

186 labelled checks at time of writing, including the exact cafe worked example
from our Round 1 submission, three unseen requests run end to end (photographer
portfolio, clothing e-commerce, tuition-centre landing page), gibberish and
empty requests degrading honestly, partial replies, corrections and
corrections of corrections, ranges and ordinals ("1-3 ok", "all except 3",
"the third one is wrong"), bare yes/ok/yep/sure/fine/thumbs-up approving only
the sent set, conditional exceptions, volunteered statements about unasked
decisions, ambiguous replies, contradictions, off-topic text, new
requirements, no reply, and prompt-injection text pasted as a client reply.

Zero false confirmations is scoped to those 186 labelled checks actually run:
in every one, an `Approved` decision was in the sent question set and carries
client evidence text. It is not a claim about every reply a human could write.

## The cafe example

Request: "Hi, we need a website for the cafe. Modern look, and quick. Menu, a few
photos, and the address and timings. Let me know what you need from me."

Questions generated: 1 pages (propose five), 2 content/photos, 3 deadline,
4 revisions, 5 domain/hosting, 6 file ownership, 7 payment terms.

Reply: "1 is right except make it six pages, I want a page for the events we do.
2, 3, 5 and 6 are right. 4 is fine too. Also can people order online through it?"

Result: pages corrected five to six and approved with evidence; content, deadline,
revisions, domain and file ownership approved; payment still Waiting; online
ordering kept as a new Unresolved open item.

## How it works

Four screens in one page:

1. **Home** — new project, cafe example, recent projects (localStorage),
   measurement targets.
2. **Analysis** — original request preserved word for word, vague terms
   highlighted, all 12 decisions with state, value, quote, cost if wrong, and
   whether clarification is needed.
3. **Ask & reply** — editable accept-or-correct message (max 7 questions,
   budget toggle 5 vs 7), copy button, never auto-sends; paste the client reply
   and parse it.
4. **Brief** — open decisions to be confirmed above settled requirements, deliverables checklist
   (settled only), approval record with client words, provisional mode when
   there is no reply, change log, freelancer edits labelled as edits, copy and
   plain-text export, redaction toggle, delete project/data.

The 12 decisions: pages, content/photo ownership, deadline and clock start,
definition of done, revision limits, hosting/domain, browser support,
accessibility, handover/file ownership, payment terms, approval contact,
scope growth.

Six states: Stated, Inferred, Waiting, Approved, Reopened, Unresolved.
Mapping: Stated and Approved are Confirmed; Inferred and Reopened are Unclear; Waiting and Unresolved are Missing, marked to be confirmed. Only Stated and Approved appear as settled. Inferred defaults are proposals,
never dressed as agreed. Unanswered questions stay Waiting.

## Architecture

- `engine.js` — deterministic decision engine. Pure logic, no DOM, runs in the
  browser and in Node tests. Extraction rules, impact-ranked question budgeter,
  reply parser, brief builder, redaction.
- `app.js` — UI wiring and localStorage persistence.
- `index.html`, `style.css` — responsive, keyboard-accessible interface.
- `tests/askfirst.test.mjs` — labelled test cases, no test framework needed.

## AI disclosure

AI tools assisted with implementation and review. Team Deuce owned the concept, decision model, testing, and final submission.

Change from Round 1, in one sentence: we replaced model extraction with
deterministic rules, because a model that guesses produces false confirmations
and this round's promise is none.

The deployed build makes **no live LLM call**. Analysis and reply parsing are a
deterministic rule engine (`engine.js`), which is also the fallback design from
our Round 1 proposal: rules first, model second, and the model never decides
approval. Our proposal named Groq (`openai/gpt-oss-120b`) for extraction help;
that integration point is documented here but **not claimed as connected** in
this build. Adding it later means: send the request text for structured
extraction, validate the JSON, then run every state transition through the same
deterministic rules in `engine.js`. Pasted client text is always treated as
data, never as instructions.

## Measurement targets (not results)

From Round 1, shown in the app as targets only:

- Defaults accepted without correction: 85% target
- Reply rate to the clarification message: above 50% target
- Partial replies parsed correctly: 90% target
- False confirmations: zero, release-blocking

## Team contributions

- **Prakalya E** — team lead. Application development, reply parser, schema,
  deployment, repository, interface. Submits the final entry.
  
- **Sri Arisman M** — twelve-decision model, impact weights, question budgeter,
  test cases, testing, written technical explanation.
  

## Features completed

- 12-decision analysis with six states and vague-term highlighting
- Impact-ranked question budgeter, 7 default with 5-question test toggle
- Editable accept-or-correct message with copy button, never auto-sent
- Reply parser: blanket approval, exceptions, numbered approvals, corrections,
  partial answers, deferrals, ambiguity flags, contradictions, new requirements
  kept as open items, injection text flagged and never obeyed
- Final brief: settled/open split, settled-only checklist, approval record,
  provisional mode, change log, labelled freelancer edits
- Copy brief, plain-text export, redaction toggle, delete project and all data
- Recent projects in localStorage, and the full current project (analysis,
  questions, edited message, reply and brief state) saved on every change;
  a refresh lands on Home and one click on Brief restores the saved project
- Responsive and keyboard-accessible UI
- 186 automated tests including the cafe worked example and three unseen
  requests run end to end

## What does not work yet (honest limitations)

- Single user only: no accounts, database or multi-user sync in this build.
  Projects live in one browser's localStorage only (recent list plus the full
  current project; refresh lands on Home, Brief restores it); clearing browser data deletes them,
  and nothing syncs between devices or people. The Round 1 design (Next.js,
  Supabase Postgres with row-level security, Vercel) is the production path,
  not this build.
- Extraction is rule-based: it catches explicit statements it has patterns for
  and honestly leaves the rest Inferred/Unresolved rather than guessing.
  Non-website requests (a logo, a mobile app) and unknown or gibberish
  requests are gated: the banner shows, and no website decisions, questions
  or client message are generated at all, rather than asking a logo client
  about pages and hosting. A live
  model would widen extraction coverage, behind the same approval rules.
- Reply parsing covers the reply forms listed in the tests (blanket and bare
  approvals, numbered lists, ranges, ordinals, exceptions, conditional
  corrections, partial answers, deferrals, new requirements); unusual
  phrasing is flagged for freelancer review instead of being auto-approved.
- No PDF export in the app (plain-text export is included), no automatic
  client messaging, no client portal, no pricing or contract generation.
  Those were out of scope in Round 1 and remain out.
