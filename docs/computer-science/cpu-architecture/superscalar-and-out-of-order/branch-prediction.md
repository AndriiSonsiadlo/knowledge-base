---
id: branch-prediction
title: Branch Prediction
sidebar_label: Branch Prediction
sidebar_position: 2
tags: [computer-science, cpu, branch-prediction, pipelining]
---

# Branch Prediction

A pipelined core fetches the next instruction long before the current one has executed. After a
conditional branch, it does not yet know which instruction is next: the branch's condition is
computed several stages later. Waiting would leave the front of the pipeline empty after every
branch, and branches are common (loops, `if`, function returns). So the core **predicts** the
outcome, keeps fetching down the predicted path, and repairs the damage when the guess is wrong.
How well it guesses decides how much of a wide, deep core's capacity is used.

**Prerequisites:** [Pipelining](../pipelining.md) (control hazards and flushes),
[Superscalar Issue](./superscalar-issue.md).

## What has to be predicted

For each fetched instruction, before it is even decoded, the front end needs two answers:

1. **Is this a branch, and where does it go?** A **branch target buffer (BTB)** is a cache indexed
   by instruction address that remembers the target of branches seen before.
2. **If conditional, is it taken?** This is the **direction predictor**, the subject of most of this
   page.

Returns get a small dedicated stack, the **return address stack**: a call pushes its return
address, a return pops it, so the prediction is right whenever calls and returns nest normally.

<Diagram flow title="Predict, speculate, verify" accent="amber" caption="A correct guess costs nothing. A wrong one throws away every instruction fetched after the branch.">
  <DiagramNode icon="target" title="Fetch branch">The BTB and direction predictor supply a guess in the fetch stage.</DiagramNode>
  <DiagramArrow label="predicted next PC" />
  <DiagramNode icon="rocket" title="Fetch down the guessed path">Instructions after the branch enter the pipeline speculatively.</DiagramNode>
  <DiagramArrow label="branch reaches execute" />
  <DiagramNode icon="check" title="Compare actual outcome" accent>Right: keep going. Wrong: flush younger instructions, refetch from the correct PC.</DiagramNode>
  <DiagramArrow label="update tables" dashed />
  <DiagramNode variant="pill">Predictor learns the outcome</DiagramNode>
</Diagram>

## Direction predictors, from simplest to real

### Static rules

With no history, a common rule is "backward branches taken, forward not taken": a backward branch is
usually the bottom of a loop, which repeats. It costs no hardware and is wrong at least once per loop.

### One-bit predictor

Keep one bit per branch: what it did last time. Predict the same again. A loop that runs `n` times
mispredicts twice per visit: at the exit (bit says taken) and at the first iteration of the next
visit (bit now says not taken).

### Two-bit saturating counter

Keep a counter from 0 to 3 per branch. Predict taken at 2 or 3. Increment on taken, decrement on not
taken, never past the ends. A single surprise moves the counter from 3 to 2, which still predicts
taken, so a loop exit costs one misprediction instead of two. This design is from J. E. Smith (1981).

<Diagram title="Two-bit counter states" accent="amber" caption="T = branch was taken, N = not taken. It takes two surprises in a row to flip the prediction.">
  <DiagramRow>
    <DiagramNode title="0: strongly not taken">predict N</DiagramNode>
    <DiagramArrow direction="right" label="T" />
    <DiagramNode title="1: weakly not taken">predict N</DiagramNode>
    <DiagramArrow direction="right" label="T" />
    <DiagramNode title="2: weakly taken">predict T</DiagramNode>
    <DiagramArrow direction="right" label="T" />
    <DiagramNode title="3: strongly taken" accent>predict T</DiagramNode>
  </DiagramRow>
</Diagram>

N moves one state left; T at state 3 and N at state 0 stay put.

### Using history

A counter cannot learn a pattern like "taken, not taken, taken, not taken": it just averages. A
**two-level** predictor (Yeh and Patt, 1991) keeps the last few outcomes of the branch as a
**history** and uses that history to pick one of several counters. Each history pattern gets its own
counter, so "after T,N comes T" and "after N,T comes N" are learned separately. Modern cores combine
many history lengths, and global history across branches; the TAGE family (Seznec and Michaud, 2006)
is the published design most current predictors descend from. Vendors do not document their
predictors in detail, so treat any specific claim about a given chip's predictor as unverified unless
the vendor's optimization manual states it.

## Try the predictors

Choose a branch pattern and a predictor. Each cell is one execution of the branch: its actual
outcome, filled in where the predictor was wrong.

<Simulator title="Predictor accuracy vs pattern" accent="amber" caption="Simulated in your browser on 200 outcomes. The two-level predictor here uses 3 bits of this branch's history to select one of eight 2-bit counters. The penalty is a parameter, not a measured value for any chip." params={[
  { id: "pat", label: "Branch pattern", value: "loop4", options: [
    { value: "always", label: "Always taken" },
    { value: "loop4", label: "Loop of 4 (T T T N)" },
    { value: "loop8", label: "Loop of 8 (7 x T, then N)" },
    { value: "alt", label: "Alternating (T N)" },
    { value: "rand", label: "Random (data-dependent if)" },
  ] },
  { id: "pred", label: "Predictor", value: "two", options: [
    { value: "static", label: "Static: always taken" },
    { value: "one", label: "1-bit last outcome" },
    { value: "two", label: "2-bit counter" },
    { value: "hist", label: "2-level: history + counters" },
  ] },
  { id: "pen", label: "Mispredict penalty", min: 5, max: 30, value: 15, unit: "cycles", hint: "Illustrative; real penalties depend on the microarchitecture." },
]}>
  {({ pat, pred, pen }) => {
    const N = 200;
    let seed = 12345;
    const out = [];
    for (let i = 0; i < N; i++) {
      if (pat === "always") out.push(1);
      else if (pat === "loop4") out.push(i % 4 === 3 ? 0 : 1);
      else if (pat === "loop8") out.push(i % 8 === 7 ? 0 : 1);
      else if (pat === "alt") out.push(i % 2 === 0 ? 1 : 0);
      else { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; out.push(seed >= 0x40000000 ? 1 : 0); }
    }
    let bit = 1, ctr = 2, hist = 0;
    const ctrs = Array(8).fill(2);
    const miss = out.map((t) => {
      let p;
      if (pred === "static") p = 1;
      else if (pred === "one") { p = bit; bit = t; }
      else if (pred === "two") { p = ctr >= 2 ? 1 : 0; ctr = t ? Math.min(3, ctr + 1) : Math.max(0, ctr - 1); }
      else { const c = ctrs[hist]; p = c >= 2 ? 1 : 0; ctrs[hist] = t ? Math.min(3, c + 1) : Math.max(0, c - 1); hist = ((hist << 1) | t) & 7; }
      return p !== t;
    });
    const misses = miss.filter(Boolean).length;
    const acc = 1 - misses / N;
    return (
      <div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "2px", marginBottom: "0.75rem" }} role="img" aria-label={`First 48 outcomes: ${misses} mispredictions in ${N} overall`}>
          {out.slice(0, 48).map((t, i) => (
            <span key={i} title={`#${i + 1}: ${t ? "taken" : "not taken"}${miss[i] ? ", mispredicted" : ""}`} style={{ width: "1.4rem", textAlign: "center", fontFamily: "var(--ifm-font-family-monospace)", fontSize: "0.75rem", borderRadius: "3px", border: "1px solid var(--kb-dg-stroke)", background: miss[i] ? "var(--kb-dg-accent)" : "transparent", color: miss[i] ? "var(--kb-dg-bg)" : "var(--kb-dg-text)", fontWeight: miss[i] ? 700 : 400 }}>{t ? "T" : "N"}</span>
          ))}
        </div>
        <SimBars items={[
          { label: "Accuracy", value: acc, max: 1, highlight: true, format: (v) => `${(v * 100).toFixed(1)}%` },
          { label: "Mispredictions", value: misses, max: N, format: (v) => `${v} / ${N}` },
          { label: "Cycles lost per 100 branches", value: (misses / N) * 100 * pen, max: 1500, format: (v) => v.toFixed(0) },
        ]} />
      </div>
    );
  }}
</Simulator>

Things to notice:

- **Loop of 4, 1-bit vs 2-bit:** 1-bit misses twice per visit (the exit, then the next first
  iteration), 2-bit misses once. The history predictor learns the whole pattern: after `T T T` comes
  `N`.
- **Loop of 8:** the history predictor is no better than a 2-bit counter. Three bits of history
  cannot tell the 7th `T` from the 3rd. Longer histories fix this, which is why real predictors keep
  many history lengths.
- **Alternating:** a 2-bit counter is stuck guessing wrong half the time or worse; the history
  predictor learns it perfectly after a few outcomes.
- **Random:** every predictor sits near 50%. No history helps when the outcome is genuinely
  unpredictable. This is the case that hurts in real code.

## Worked example: an unpredictable `if`

```c title="branch.c"
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

#define N 32768
static int cmp(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }

static double run(const int *data) {
    struct timespec t0, t1;
    long long sum = 0;
    clock_gettime(CLOCK_MONOTONIC, &t0);
    for (int rep = 0; rep < 2000; ++rep)
        for (int i = 0; i < N; ++i)
            if (data[i] >= 128) sum += data[i];   /* the branch under test */
    clock_gettime(CLOCK_MONOTONIC, &t1);
    printf("  sum=%lld ", sum);
    return (t1.tv_sec - t0.tv_sec) + (t1.tv_nsec - t0.tv_nsec) / 1e9;
}

int main(void) {
    static int data[N];
    srand(1);
    for (int i = 0; i < N; ++i) data[i] = rand() % 256;
    printf("random: %.2f s\n", run(data));
    qsort(data, N, sizeof data[0], cmp);           /* same values, sorted */
    printf("sorted: %.2f s\n", run(data));
    return 0;
}
```

Both runs do identical arithmetic on identical values. On random data the branch is taken about half
the time with no pattern; on sorted data it is not taken for the first half and taken for the
second, which any predictor learns.

Measured on one machine (Intel Core i5-12600KF, GCC 15.2, `-O2 -fno-if-conversion
-fno-if-conversion2 -fno-tree-vectorize` to keep a real branch): random about 0.19 s, sorted about
0.01 s. With plain `-O2` GCC vectorized the loop into branch-free code and both runs took about the
same time. That second result is the practical lesson: the fix for an unpredictable branch is often
to remove it (a conditional move or a mask), which compilers do when they can prove it is safe.

## Misconceptions

- **"Branches are slow."** Predicted branches are nearly free. Mispredicted ones are expensive.
  Loop branches and error checks that almost never fire predict very well.
- **"Sorting the data is the fix."** Sorting changed the branch's predictability, but sorting costs
  far more than the loop in most programs. Removing the branch, or restructuring the data, is the
  usual fix.
- **"Branch-free code is always faster."** A conditional move always waits for both inputs; a
  well-predicted branch lets the core run ahead. For predictable conditions a branch can win.

## Recall

<Arrange title="Match the pattern to the simplest predictor that handles it well" slots={["Always taken", "Loop of 100 iterations", "Alternating T N", "Random data"]} items={["Static: always taken", "2-bit saturating counter", "History-based predictor", "None: remove the branch"]} />

<Recall
  invariant="The front end must guess the next PC every cycle. A wrong guess flushes everything fetched after the branch."
  costs={[["Correct prediction", "about free"], ["Misprediction", "flush and refetch: deeper pipelines lose more"], ["2-bit counter on a loop", "1 miss per loop exit"], ["Any predictor on random outcomes", "about 50% accuracy"]]}
  reachFor="A hot loop with a data-dependent if that runs slower than its instruction count suggests."
  trap="Benchmarking branchy code at -O2 and seeing no effect: the compiler may already have turned the branch into a conditional move or vector mask." />

## References

- J. E. Smith, "A Study of Branch Prediction Strategies", ISCA 1981: the 2-bit saturating counter.
- T.-Y. Yeh and Y. N. Patt, "Two-Level Adaptive Training Branch Prediction", MICRO 1991.
- A. Seznec and P. Michaud, "A case for (partially) TAgged GEometric history length branch prediction", *Journal of Instruction-Level Parallelism* 8, 2006.
- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, chapter 3 (dynamic branch prediction).
- Computerphile, [How Branch Prediction Works in CPUs](https://www.youtube.com/watch?v=nczJ58WvtYo).

## Related Pages

- [Out-of-Order Execution](./out-of-order-execution.md): how mispredicted work is discarded without leaving a trace in registers.
- [Speculative Execution and Spectre](./speculative-execution-and-spectre.md): the trace it does leave in the cache.
