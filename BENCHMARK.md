# e2e bakeoff benchmark

Four lanes on the same sandbox, scenarios S1-S6: Playwright (+ test agents), e2e.com, Maestro web, Stagehand agentic (claude-sonnet-5-5). CI runs are `workflow_dispatch` on `main`, ubuntu-latest, 2026-12-08.

## Summary

| lane | median local time | median CI time (job) | p95 CI time (job) | $ per run (tokens) | CI $ per 1000 runs (estimate) | pass rate over 30 | FLAKY correctness | upkeep I1-I3 (time, $) | weakened asserts |
|---|---|---|---|---|---|---|---|---|---|
| Playwright | ~34 s | 90 s | 193 s | $0 (no LLM) | $16 | 30/30 | correct failures; retry can mask as flaky pass | 12 min, $0.87 | 0 |
| e2e.com (cache) | ~37 s | 99 s | 218 s | $0.039 (39k in / 0.8k out) | $16 | 15/15 (15 runs) | correct failures with cause | 3 min, $0.17 | 0 |
| e2e.com (--no-cache) | ~47 s | 89 s | 393 s | $0.085 (108k in / 2.1k out) | $16 | 15/15 (15 runs) | correct failures with cause | 3 min, $0.17 | 0 |
| Maestro | ~200 s | 226 s | 246 s | $0 (no LLM) | $32 | 30/30 | correct failures, terse message | 16 min, $0.00 | 0 |
| Agentic (Stagehand) | ~228 s | 262 s | 382 s | $0.534 (147k in / 6.1k out) | $40 | 30/30 | correct failure with last state | 22 min, $3.00 | 0 |

## Method and caveats

| item | detail |
|---|---|
| Runs | 30 per lane (e2e.com 15 with committed replay cache, 15 with `--no-cache`); FLAKY=1: 10 per lane (agentic 20, extra 10 added because the first 10 were all green) |
| Local medians | Taken from each lane's REPORT.md 10-run local numbers, not re-measured here |
| Iterations | `iter/i1..i3` off main, repairs on `repair/<lane>-iN` branches, measured locally by one agent per lane, not merged. Break and repair numbers are single runs |
| I2 deviation | The portal inbox was already a table, so the list-to-table half was applied to the CRM clients `ul` (the only portal list) |
| Time to green | Measured by an LLM agent; manual lanes (Maestro, Agentic edits) carry agent time as a proxy for a human. Maestro I1 raw 979 s included two externally killed stacks; 360 s is a clean estimate |
| Weakened asserts | Every repair diff was inspected line by line by the lane agent; none found. Edits added steps (open modal, tap Confirm) or renamed labels |
| e2e.com cache | S3's `agent.act` recording never replays (random OAuth `state` in the recorded start path), so the cached suite still makes 6 model calls: S3 act, S4 waitFor, S5 assert. Failed runs evict recordings, so the first repair run after a break pays re-record cost |
| e2e.com infra | One local `APP_UNREACHABLE` (runner-booted stack exited after ready) in an I2 stability run; not seen in CI |
| Playwright healer | Fixed every iteration in one invocation with no shell access; each Publish/Connect locator lives in several spec files so one rename costs several edits. Confirm/Cancel and Retry-without-dialog paths are not covered by any lane's repaired tests |
| Agentic weakness | S4 can observe a stale `ready` in admin before the re-render starts; the portal body check catches it. Its wait predicates cost one LLM call per poll |
| Prices | Token price and the CI rate are assumptions (see above) |

## Speed (CI ubuntu-latest, seconds)

| lane | runs | suite median | suite p95 | run-step median | job median | job p95 | job max | local suite (lane REPORT, M-series Mac) |
|---|---|---|---|---|---|---|---|---|
| Playwright | 30 | 38 | 42 | 38 | 90 | 193 | 231 | ~34 s |
| e2e.com (cache) | 15 | 36 | 40 | 38 | 99 | 218 | 222 | ~37 s |
| e2e.com (--no-cache) | 15 | 48 | 51 | 49 | 89 | 393 | 760 | ~47 s |
| Maestro | 30 | 195 | 202 | 207 | 226 | 246 | 253 | ~200 s |
| Agentic (Stagehand) | 30 | 208 | 222 | 210 | 262 | 382 | 411 | ~228 s |

Job time includes checkout, installs and browser download. The browser/install step varied from seconds to about 12 minutes on some runners (outliers on all lanes, see appendix), which inflates job p95 and max; suite time is the stable number.

## Cost per run (LLM tokens and CI minutes)

| lane | LLM calls/run | input tok/run (median) | output tok/run (median) | LLM $/run (median) | LLM $/1000 runs | CI $/1000 runs (estimate) |
|---|---|---|---|---|---|---|
| Playwright | 0 | 0 | 0 | $0 | $0 | $16 |
| e2e.com (cache) | 6 | 39,131 (incl. 33,960 cache read) | 753 | $0.039 | $39 | $16 |
| e2e.com (--no-cache) | 12 | 107,803 (incl. 101,973 cache read) | 2,129 | $0.085 | $85 | $16 |
| Maestro | 0 | 0 | 0 | $0 | $0 | $32 |
| Agentic (Stagehand) | 80 | 146,686 | 6,108 | $0.534 | $534 | $40 |

Assumptions: Sonnet-class price $3 / $15 per MTok input / output, cache read $0.30, cache write $3.75 (not verified against the price list). e2e.com input tokens include cache reads and writes, so uncached input is billed at $3 and the cache parts at their own rates. Stagehand reports no cache split, all input billed at $3. CI $ is an estimate: median job minutes rounded up times $0.008 per minute (GitHub Linux private-repo rate) times 1000. This repo is public so the actual runs cost $0 in minutes.

## Reliability at scale (FLAKY off, 30 runs per lane)

| lane | runs | full-suite passes | scenario passes | failed scenarios | flaky passes (retry masked) | pass rate |
|---|---|---|---|---|---|---|
| Playwright | 30 | 30/30 | 180/180 | 0 | 0 | 100% |
| e2e.com (15 cache + 15 --no-cache) | 30 | 30/30 | 180/180 | 0 | 0 | 100% |
| Maestro | 30 | 30/30 | 180/180 | 0 | 0 | 100% |
| Agentic (Stagehand) | 30 | 30/30 | 180/180 | 0 | 0 | 100% |

Playwright runs with `retries: 1` under CI (config unchanged), so a masked flake would show as a flaky pass; none occurred with FLAKY off.

## FLAKY=1 handling (about 10% of renders fail)

| lane | runs | full-suite passes | failed scenarios | flaky passes | how it reported | verdict |
|---|---|---|---|---|---|---|
| Playwright | 10 | 7/10 | 1 | 2 | Expectation on row status: received `failed Edit Retry`, expected /ready/. Retry re-runs the test with a fresh render | Correct failure when both attempts hit a failed render; a retry that gets a good render reports flaky pass (HTML report flags it). Retries hide a 10% app defect unless flaky is treated as a failure |
| e2e.com (5 cache + 5 --no-cache) | 10 | 8/10 | 2 | 0 | agent.waitFor timed out, judgment text says Welcome row shows `failed`, not `ready` | Correct failure with the cause stated. No retries configured, no flaky passes |
| Maestro | 10 | 7/10 | 4 | 0 | `Assertion is false: "ready" is visible` | Correct failure, terse message (does not say the row showed `failed`). No retries |
| Agentic (Stagehand) | 20 | 19/20 | 1 | 0 | S4 timeout waiting for inbox; last extraction shows Policy status `failed` | Correct failure with last observed state. 19/20 FLAKY runs passed (extra 10 runs added because the first 10 were all green) |

No hangs: every FLAKY run finished inside its normal suite time plus at most one test timeout. A failed render is an app behaviour, so a failing scenario is the correct outcome; a pass despite a failed render would be a false pass and none was seen. Exposure differs per lane (renders that can randomly fail per run: Playwright 3, others 2), so failure counts are not directly comparable at n=10.

## Upkeep per iteration (local, repair branches `repair/<lane>-iN` off `iter/iN`)

| lane | iter | scenarios broken | repair path | time to green (s) | repair LLM $ | test lines +/- | weakened asserts | notes |
|---|---|---|---|---|---|---|---|---|
| Playwright | I1 | 5: S2,S3,S4,S5,S6 | healer agent (1 invocation) | 272 | $0.30 | +5/-5 | 0 |  |
| Playwright | I2 | 5: S2,S3,S4,S5,S6 | healer agent (1 invocation) | 253 | $0.27 | +3/-2 | 0 | one S6 render flake in stability runs |
| Playwright | I3 | 4: S2,S4,S5,S6 | healer agent (1 invocation) | 199 | $0.30 | +16/-4 | 0 |  |
| e2e.com | I1 | 3: S2,S3,S5 | manual locator edits; act steps re-record | 72 | $0.07 | +3/-3 | 0 |  |
| e2e.com | I2 | 3: S1,S3,S4 (+S2,S5 self-healed) | manual locator edits; act steps re-record | 49 | $0.04 | +3/-2 | 0 | act steps S2,S5 healed correctly; one infra error APP_UNREACHABLE in a stability run |
| e2e.com | I3 | 2: S2,S5 | manual locator edits; act steps re-record | 51 | $0.07 | +6/-0 | 0 |  |
| Maestro | I1 | 3: S2,S3,S5 | manual YAML | 360 | $0.00 | +5/-5 | 0 | raw 979 s inflated by stack kills; clean estimate 360 s |
| Maestro | I2 | 2: S2,S5 | manual YAML | 305 | $0.00 | +4/-0 | 0 |  |
| Maestro | I3 | 2: S2,S5 | manual YAML | 316 | $0.00 | +8/-0 | 0 | Confirm steps duplicated in S2 and S5 |
| Agentic | I1 | 3: S2,S3,S5 | manual NL step edits | 546 | $1.27 | +4/-4 | 0 | 4 LLM runs, one wasted by a failed sed and one by a killed stack |
| Agentic | I2 | 3: S1,S2,S5 | manual NL step edits | 428 | $0.89 | +8/-6 | 0 |  |
| Agentic | I3 | 2: S2,S5 | manual NL step edits | 363 | $0.84 | +8/-2 | 0 |  |

Time to green is from the end of the break run to the first full green run, measured by an LLM agent driving each lane, so manual lanes carry agent edit time as a proxy for a human. Repair $ counts LLM spend from the break run's end to green (for e2e.com it includes cache re-recording; break-run costs: e2e.com $0.010 / $0.093 / $0.033, Agentic $0.37 / $0.34 / $0.51). Lines are test code only; e2e.com also changed 2-3 cache files per iteration.

## Appendix: raw run IDs (workflow_dispatch on main, repo RajVarsani/e2e-bakeoff)

Per-run data (scenario results, durations, tokens, $) is in `data/benchmark-runs.jsonl`. Run URL: `https://github.com/RajVarsani/e2e-bakeoff/actions/runs/<id>`.

| lane / mode | run IDs |
|---|---|
| playwright std | 48119905607 48120005365 48120109676 48120217128 48120322620 48120574422 48120741596 48120921671 48121027444 48121208498 48121456540 48121626145 48121801697 48121974941 48122079595 48122256934 48122425510 48122592925 48122763784 48122858630 48122953916 48123204138 48123301193 48123538712 48123635267 48123879363 48124049131 48124150000 48124390375 48124492262 |
| playwright flaky | 48124692038 48124855774 48125113252 48125296508 48125466571 48125712007 48125883699 48126134321 48126237333 48126482768 |
| e2ecom std | 48119978883 48120084815 48120189943 48120290484 48120548140 48120717432 48120893736 48121001239 48121181680 48121430323 48121528962 48121703781 48121876566 48122051442 48122233092 |
| e2ecom nocache | 48122397894 48122568916 48122738997 48122834578 48122930581 48123179259 48123274762 48123515436 48123610549 48123853412 48123951101 48124125156 48124296101 48124467573 48124562148 |
| e2ecom flaky | 48124832785 48124929620 48125197872 48125369214 48125688276 48125859844 48126109533 48126210193 48126457559 48130420651 |
| maestro std | 48119929102 48120030528 48120137144 48120241614 48120420196 48120669591 48120843825 48120947581 48121052155 48121379312 48121480013 48121651795 48121827387 48121998431 48122104877 48122349580 48122522387 48122618258 48122786137 48122882238 48122978094 48123227745 48123466828 48123562044 48123732609 48123901698 48124074163 48124177070 48124417547 48124516029 |
| maestro flaky | 48124715459 48124878656 48125141996 48125321591 48125491252 48125739442 48125982614 48126159356 48126263340 48126579250 |
| agentic std | 48119954669 48120057175 48120163359 48120267389 48120447788 48120693987 48120866628 48120973144 48121157429 48121405975 48121506879 48121678303 48121851428 48122025388 48122134896 48122375260 48122544130 48122715109 48122810295 48122906324 48123153734 48123252442 48123491289 48123586322 48123756425 48123924934 48124100029 48124199939 48124440049 48124540103 |
| agentic flaky | 48124809594 48124904507 48125169921 48125344659 48125514845 48125762168 48126081511 48126186528 48126287838 48130416306 48135940156 48135953511 48135968809 48135986945 48136000798 48136016108 48136032086 48136047277 48136059421 48136073238 |
