---
id: superscalar-issue
title: Superscalar Issue and Instruction-Level Parallelism
sidebar_label: Superscalar Issue
sidebar_position: 1
tags: [computer-science, cpu, superscalar, ilp]
---

# Superscalar Issue and Instruction-Level Parallelism

A [pipeline](../pipelining.md) finishes at best one instruction per cycle, because each stage holds
one instruction. To go beyond that, a core has to widen the stages: fetch, decode and execute
several instructions in the same cycle. A core that can do this is **superscalar**. Whether the
extra width is used depends on the program: two instructions can run in the same cycle only if
neither needs the other's result. This page is about that limit.

**Prerequisites:** [Pipelining](../pipelining.md) (stages, data hazards, dependency chains).

## Width and instructions per cycle

The **issue width** is how many instructions a core can start executing per cycle. The measure of
how many it actually completes is **IPC** (instructions per cycle). A scalar pipeline has IPC of at
most 1; a superscalar core of width W has IPC of at most W.

<Figure src="/img/cs/cpu-architecture/superscalar-pipeline.png" alt="Two rows of instructions advancing together through the same five pipeline stages, so two instructions occupy each stage per cycle" caption="A two-wide superscalar pipeline: every stage holds two instructions per cycle." />

Widening is not just more ALUs. Every stage must handle W instructions: the fetch unit must deliver
W per cycle, the decoder must decode W at once (hard for x86's variable-length encoding, see
[ISA](../instruction-set-architecture.md)), the register file needs enough read ports for all
operands, and the hazard check must compare every pair of instructions in the group.

## Instruction-level parallelism is the real limit

**Instruction-level parallelism (ILP)** is the number of instructions in a stretch of code that do
not depend on each other and so could run at the same time. Width only helps up to the ILP the code
offers.

```text
# One chain: each line needs the previous result. ILP = 1.
add x1, x1, x2
add x1, x1, x3
add x1, x1, x4
add x1, x1, x5

# Two chains: lines 1 and 2 are independent, as are 3 and 4. ILP = 2.
add x1, x1, x2
add x6, x6, x3
add x1, x1, x4
add x6, x6, x5
```

The model below is idealized: every instruction takes one cycle, the code is split into a number of
equally long independent chains, and nothing else (cache misses, branches) gets in the way. It shows
the shape of the relation, not the speed of a real chip.

<Simulator title="Issue width vs available parallelism" accent="blue" caption="Idealized model: N one-cycle instructions spread evenly over C independent chains. Each cycle the core starts at most W instructions and at most one per chain, so cycles = ceil(N / min(W, C)) when the chains are equal." params={[
  { id: "w", label: "Issue width (W)", min: 1, max: 8, value: 4 },
  { id: "c", label: "Independent chains (C)", min: 1, max: 8, value: 1, hint: "1 = one long dependency chain" },
  { id: "n", label: "Instructions (N)", min: 8, max: 64, step: 8, value: 32 },
]}>
  {({ w, c, n }) => {
    const ipc = Math.min(w, c);
    const cycles = Math.ceil(n / ipc);
    return <SimBars items={[
      { label: "IPC", value: ipc, max: 8, highlight: true, format: (v) => v.toFixed(0) },
      { label: "Cycles", value: cycles, max: 64, format: (v) => `${v}` },
      { label: "Unused issue slots", value: (w - ipc) * cycles, max: 448, format: (v) => `${v}` },
    ]} />;
  }}
</Simulator>

Set C = 1 and raise W from 1 to 8: nothing improves, and the unused slots grow. A wider core running a
single dependency chain is pure waste. Raise C and the width pays off until C reaches W.

## Worked example: reading the dependencies

Which of these can issue together on a 2-wide in-order core?

```text
1: ld   x1, 0(x10)
2: add  x2, x1, x3     # needs x1 from 1
3: add  x4, x5, x6     # independent
4: sub  x7, x4, x2     # needs x4 from 3 and x2 from 2
```

<Walkthrough title="Pairing on a 2-wide in-order core" accent="blue" caption="In-order issue: an instruction can never issue before an earlier one, so a stall blocks everything behind it. Simplified: one-cycle latencies, a load result usable the next cycle.">
  <Step title="Cycle 1">

Issue 1 (`ld`). Instruction 2 needs `x1`, which does not exist yet, so it cannot pair with 1.
In-order issue also stops 3 from jumping ahead of 2. <StepChange>One slot wasted.</StepChange>

  </Step>
  <Step title="Cycle 2">

`x1` is ready. Issue 2 and 3 together: 3 does not depend on 2. <StepChange>Both slots used.</StepChange>

  </Step>
  <Step title="Cycle 3">

Issue 4, which needed both 2 and 3. Nothing remains to pair it with. Total: 3 cycles for 4
instructions, IPC about 1.3.

  </Step>
</Walkthrough>

If the core could start 3 in cycle 1, ahead of 2, it would fill the wasted slot. That is exactly
what [out-of-order execution](./out-of-order-execution.md) adds. And the `ld` in real hardware can
take far longer than one cycle on a cache miss, which makes the reordering much more valuable.

## Misconceptions

- **"An 8-wide core runs 8 instructions per cycle."** Width is a ceiling. Real code is held below it
  by dependencies, branches and memory stalls; measured IPC is usually well under the width.
- **"Higher clock frequency means a faster CPU."** Time = instructions / (IPC x frequency). A core
  with lower frequency and higher IPC can be faster.
- **"Superscalar means multicore."** Superscalar is parallelism inside one instruction stream on one
  core. [Multicore](../multicore-and-parallelism.md) runs separate instruction streams.

## Recall

<Arrange title="Order from least to most instruction throughput" items={["Non-pipelined: one instruction finishes before the next starts", "Scalar pipeline: at most one per cycle", "In-order superscalar: up to W per cycle, stalls block the group", "Out-of-order superscalar: up to W per cycle, independent work fills stalls"]} />

<Recall
  invariant="IPC is at most min(issue width, the parallelism the code offers). Width beyond the code's ILP sits idle."
  costs={[["Scalar pipeline", "IPC at most 1"], ["W-wide superscalar", "IPC at most W"], ["One dependency chain", "IPC about 1 at any width"]]}
  reachFor="Explaining why splitting a reduction into independent accumulators speeds it up, or why a wider core does not help a serial loop."
  trap="Reading the issue width as the expected IPC. It is only the ceiling." />

## References

- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, chapter 3: instruction-level parallelism, multiple issue, and its limits.
- Patterson and Hennessy, *Computer Organization and Design*, RISC-V edition, section 4.11 (parallelism via instructions: static and dynamic multiple issue).

## Related Pages

- [Branch Prediction](./branch-prediction.md): a wide core consumes branches faster, so it needs good predictions to keep fetching.
- [Out-of-Order Execution](./out-of-order-execution.md): finds independent work beyond the next few instructions.
