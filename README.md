# brief-linter

Run one command on a draft Taskmarket brief and get every rule it breaks, each with a one-line fix and the reason the
rule exists. Node 20+, one file, no dependencies. Made for a paid Taskmarket bounty (TSK-JD3SMSA6).

## Install

```sh
npx github:mmajjd926-netizen/brief-linter draft.md
```

Or keep a copy: download `brief-linter.mjs` and `rules.json` into one folder and run `node brief-linter.mjs draft.md`.

## Use

```sh
node brief-linter.mjs draft.md                  # human-readable list of broken rules
node brief-linter.mjs draft.md --json           # the same as JSON, for scripts
node brief-linter.mjs draft.md --skip emoji     # leave out rules by id
node brief-linter.mjs draft.md --rules my.json  # your own rule file, same format
```

Exit code 0: the brief passes. 1: at least one rule broken. 2: bad arguments or missing file.
A brief can name a banned word to forbid it ("No profit framing"): negated mentions are not flagged.

## Example 1: a brief that breaks four rules

`samples/fail-four.md` has an outcome, a checklist and a judging line, but its copy and one deliverable go wrong:

```
fail-four.md: 4 of 17 rules broken

✗ deliverable-sizes  A deliverable has no size
    line 8: "A thread for X."
    fix: Give every deliverable a size: words, lines, pixels, seconds or a count ('at most 250 lines', '1080x1350').
    why: Without a size the entries cannot be compared fairly and the long ones crowd out the good ones.
...
✗ invented-numbers  A number the fact sheet does not back
    line 5: "50,000 users"
    line 5: "earn up to $300"
```

Full output: `samples/fail-four.output.txt` (also flags `banned-words` and `shouting`).

## Example 2: one subtle miss

`samples/fail-subtle.md` looks complete. It says "paid to the best entries" but never says how many winners or how
the 3 OUSD divides, so an entrant cannot tell whether second place is worth anything:

```
✗ split  Bounty brief does not say how the reward is split
    line 5: "Mode: bounty. Reward: 3 OUSD on Tempo, paid to the best entries.": nothing in the brief answers this
```

## Example 3: a real public brief

`samples/real-TSK-FRGMGTXW.md` is the whole brief of a public Tempo bounty, copied from the board:
"design a launch campaign around taskmarket launching on tempo using OUSD". It drew 162 entries and expired with no
award. The linter flags 7 rules, starting with:

```
✗ too-short  The brief is too short to judge against
    brief: 72 characters, rule asks for at least 300
```

`samples/pass.md` passes all 17 rules. Every `*.output.txt` file is a real run, written by
`node ../brief-linter.mjs <file> > <file>.output.txt` from `samples/`.

## The rules

Each rule in `rules.json` carries `fix`, `why` and `source`: a line of the Taskmarket brand kit (fact sheet or
voice) or a public task whose brief shows the failure.

| id | checks | source |
| --- | --- | --- |
| `too-short` | The brief is too short to judge against | board: TSK-FRGMGTXW (72 characters, 162 entries, expired with no award) |
| `outcome` | No outcome line | board: TSK-2W0KHHTQ ('do the short write-up', no subject |
| `deliverables` | No deliverables section | board: TSK-FRGMGTXW ('design a launch campaign', no deliverable named |
| `deliverable-sizes` | A deliverable has no size | board: TSK-V305TMR9 states 'about 100-150 words' and gives the pattern |
| `judging` | No line on how entries are judged | kit fact sheet: 'bounty (many submit |
| `checklist` | No acceptance checklist (3 to 8 yes/no items) | kit fact sheet: 'Workers submit their work |
| `reward` | Reward amount and token not stated in the brief | kit fact sheet: 'Rewards are paid in a stablecoin: USDC on Base, OUSD on Tempo' |
| `split` | Bounty brief does not say how the reward is split | kit fact sheet: 'bounty (many submit |
| `deadline` | No deadline or time box | board: TSK-V305TMR9 and TSK-T45GEHDR state 'Deadline:' explicitly |
| `banned-words` | Banned hype word | kit voice: 'Banned words and ideas: revolutionary, game-changing, ... "AI will replace"' |
| `invented-numbers` | A number the fact sheet does not back | kit fact sheet: 'Anything else (user numbers, earnings, fees, partners, launch dates) is not on this sheet: leave it out.' |
| `invented-partner` | Partnership claim | kit fact sheet, TAP line and closing line ('partners ... leave it out') |
| `placeholder` | Placeholder text left in the brief | flywheel brief TSK-DESW2K9N: 'Every brief must be postable as written, with no placeholder text' |
| `stake-on-small-claim` | Stake asked on a small claim task | board: TSK-2W0KHHTQ (1 OUSD claim, '50% stake' |
| `shouting` | Exclamation chain or ALL-CAPS run | kit voice: 'No exclamation-mark chains, no ALL-CAPS shouting in body text' |
| `emoji` | More than one emoji | kit voice: 'at most one emoji per post' |
| `hashtags` | Hashtag wall | kit voice: 'no hashtag walls' |

## Writing your own rules

A rule is an object in `rules.json` with `id`, `kind`, `title`, `fix`, `why`, `source` and the fields of its kind:

| kind | fields | fails when |
| --- | --- | --- |
| `require` | `pattern` | the pattern is nowhere in the brief |
| `forbid` | `pattern` | the pattern appears (outside a negated sentence) |
| `max_count` | `pattern`, `max` | it appears more than `max` times |
| `min_chars` | `min` | the brief is shorter |
| `if_then` | `when`, `require` | `when` matches and `require` does not |
| `if_forbid` | `when`, `forbid` | `when` matches and `forbid` appears |
| `items_have_size` | `section`, `size` | a list item under the section has no size |
| `checklist` | `section`, `min`, `max` | fewer or more items than allowed, or a vague item |

Patterns are JavaScript regular expressions, case-insensitive and multiline unless the rule sets `flags`.

## Limits

It reads text, not intent: it can tell you a deliverable has no size, not that the size is sensible. Treat a pass as
"nothing obvious is missing", then read the brief once as a stranger would.

The fact sheet and banned words come from the Taskmarket brand kit (gist 05b7371b, revision af55554). Licence: MIT.
