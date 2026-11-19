---
id: speculative-execution-and-spectre
title: Speculative Execution and Spectre
sidebar_label: Speculation and Spectre
sidebar_position: 4
tags: [computer-science, cpu, speculative-execution, spectre, meltdown, security]
---

# Speculative Execution and Spectre

An out-of-order core runs instructions past branches it has only predicted. When the prediction is
wrong, the [reorder buffer](./out-of-order-execution.md) discards that work and no register or memory
location changes. For decades that was considered the whole story: wrong-path work is invisible. In
2018, the Spectre and Meltdown papers showed it is not. Wrong-path instructions can load data into
the cache, the cache is not rolled back, and the time a later load takes reveals which line was
loaded. This page explains that leak, because it changed how CPUs, compilers and kernels are built.

**Prerequisites:** [Branch Prediction](./branch-prediction.md),
[Out-of-Order Execution](./out-of-order-execution.md), and the idea that a cached load is much faster
than an uncached one ([The Memory Hierarchy](../../memory-hierarchy/the-memory-hierarchy.md)).

## Two kinds of state

**Architectural state** is what the ISA defines: registers, memory, flags. Speculation never changes
it on the wrong path. **Microarchitectural state** is everything else: cache contents, predictor
tables, TLB entries. The ISA makes no promise about it, and a misprediction does not undo it.

A **side channel** is a way to read microarchitectural state indirectly. The one Spectre used is
cache timing: time a load of some address; fast means the line was cached.

## The Spectre variant 1 gadget

Variant 1, "bounds check bypass" (Kocher et al., 2019, CVE-2017-5753), needs only ordinary code:

```c title="victim.c (fragment)"
if (x < array1_size)                 /* bounds check: a branch */
    y = array2[array1[x] * 4096];    /* two dependent loads */
```

<Walkthrough title="Leaking one byte through the cache" accent="amber" caption="Following the steps in Kocher et al., section 4. array2 is the attacker's probe array: 256 slots, one cache page apart.">
  <Step title="Train the predictor">

The attacker calls the code many times with valid `x`. The bounds-check branch is always taken, so
the predictor learns <StepChange>"taken"</StepChange>.

  </Step>
  <Step title="Flush">

The attacker evicts `array2` and `array1_size` from the cache. Now the bounds check must wait for
memory to learn the real size.

  </Step>
  <Step title="Call with a malicious x">

`x` points past `array1` at a secret byte `s`. While `array1_size` is being fetched, the core
predicts "in bounds" and runs ahead: it reads `s = array1[x]` and loads
<StepChange>`array2[s * 4096]` into the cache</StepChange>.

  </Step>
  <Step title="Squash">

`array1_size` arrives, the check fails, the branch was mispredicted. The ROB discards both loads.
`y` never changes. But the cache line for `array2[s * 4096]` <StepChange>stays cached</StepChange>.

  </Step>
  <Step title="Probe">

The attacker times a load of `array2[i * 4096]` for each `i` from 0 to 255. One is fast: that `i` is
the secret byte `s`. Repeat for the next byte.

  </Step>
</Walkthrough>

<Diagram flow title="Where the information goes" accent="amber" caption="The only path from secret to attacker runs through microarchitectural state, which speculation does not roll back.">
  <DiagramNode icon="lock" title="Secret byte s">Out of bounds, never architecturally read.</DiagramNode>
  <DiagramArrow label="wrong-path load uses s as an index" />
  <DiagramNode icon="layers" title="Cache line array2[s * 4096]" accent>Filled during speculation; not undone by the squash.</DiagramNode>
  <DiagramArrow label="timing of later loads" />
  <DiagramNode icon="eye" title="Attacker">256 timed loads; the fast one names s.</DiagramNode>
</Diagram>

The multiplier 4096 places each possible value on its own page, so neighbouring values do not share
a cache line and hardware prefetching between them is less likely.

## The family

| Name | Mispredicted structure | Effect |
|---|---|---|
| Spectre v1, bounds check bypass | Conditional branch direction | Reads past a bounds check inside the victim |
| Spectre v2, branch target injection | Indirect branch target (BTB) | Victim jumps speculatively to an attacker-chosen gadget |
| Meltdown, rogue data cache load | Permission check on a load | On affected Intel cores, user code transiently read kernel memory before the fault was raised |

Meltdown (Lipp et al., 2018, CVE-2017-5754) is different in kind: no misprediction, but a faulting
load whose value was forwarded to dependent instructions before the fault was delivered at
retirement. It was specific to certain implementations, mostly Intel cores of that period; Spectre
variants affected processors from all major vendors.

## Mitigations, by layer

- **Software barriers.** After a bounds check, a speculation barrier stops younger loads until the
  branch resolves: Intel and AMD document `lfence` for this; Arm defines `CSDB` and `SB`. The Linux
  kernel's `array_index_nospec()` instead clamps the index with a branch-free mask, so even the
  wrong path reads in bounds.
- **Indirect branches.** Retpoline (a Google-devised sequence) stops the victim's indirect branches
  from being predicted through the BTB at all: it turns each into a return, predicted from the return
  stack buffer, which the attacker cannot train. Hardware controls such as Intel's IBRS/eIBRS instead
  keep predictions trained in a less privileged context from steering more privileged code.
- **Kernel page-table isolation (KPTI).** Against Meltdown: kernel memory is not mapped at all while
  user code runs, so a transient read has nothing to read.
- **Hardware fixes.** Newer cores fix Meltdown in silicon. Spectre v1 is not fixed in general: it is
  a consequence of speculation itself, and is handled in software at sensitive bounds checks.

The kernel side (how Linux reports and selects mitigations) lives in the Linux section, linked below.

## Misconceptions

- **"Spectre reads memory through a bug in the code."** The victim code is correct: the bounds check
  works architecturally. The leak is in the hardware's speculative behaviour.
- **"The squash undoes everything."** It undoes architectural state only. Caches, predictors and
  TLBs keep what speculation did to them.
- **"Disabling speculation is the fix."** Without speculation an out-of-order core loses most of its
  performance. Mitigations are targeted: barriers at sensitive points, isolation of address spaces.

## Recall

<Arrange title="Order the steps of a Spectre v1 attack" items={["Train the branch with in-bounds x", "Flush the probe array and the bound from cache", "Call with out-of-bounds x", "Wrong path loads array2[s * 4096]", "Branch resolves and the work is squashed", "Time loads of array2 to find the fast slot"]} />

<Recall
  invariant="Speculation rolls back architectural state only. Anything it changes in caches or predictors can be measured afterwards."
  costs={[["Leak per probe round", "one value of the secret index"], ["Spectre v1 fix", "speculation barrier or index masking at the check"], ["Meltdown fix", "KPTI on affected cores, or newer silicon"]]}
  reachFor="Explaining why kernels mask array indices with array_index_nospec, or why a bounds check alone is not a security boundary against a local attacker."
  trap="Assuming a squashed instruction left no trace. It left one in the cache, and timing reads it." />

## References

- P. Kocher et al., ["Spectre Attacks: Exploiting Speculative Execution"](https://spectreattack.com/spectre.pdf), IEEE S&P 2019.
- M. Lipp et al., ["Meltdown: Reading Kernel Memory from User Space"](https://meltdownattack.com/meltdown.pdf), USENIX Security 2018.
- Intel, "Analysis of Speculative Execution Side Channels" white paper (2018): `lfence` as a speculation barrier, IBRS.
- Arm, [Architecture Reference Manual for A-profile](https://developer.arm.com/documentation/ddi0487/latest): `CSDB` and `SB` instructions.
- Linux kernel documentation, [Spectre side channels](https://docs.kernel.org/admin-guide/hw-vuln/spectre.html) (`Documentation/admin-guide/hw-vuln/spectre.rst`).
- Computerphile, [Spectre and Meltdown](https://www.youtube.com/watch?v=I5mRwzVvFGE).

## Related Pages

- [Privilege Levels and Protection](../privilege-levels-and-protection.md): the user/kernel boundary Meltdown crossed.
- [Vulnerability Classes](../../../linux/16-security/vulnerability-classes.md) and [The Syscall Table and Dispatch](../../../linux/05-syscalls-and-the-boundary/the-syscall-table-and-dispatch.md): the Linux side, including where `array_index_nospec()` is used.
