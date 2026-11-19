---
id: fences-and-acquire-release
title: Fences and Acquire/Release
sidebar_label: Fences and Acquire/Release
sidebar_position: 3
tags: [computer-science, cpu-architecture, concurrency, memory-model, fences, acquire-release]
---

# Fences and Acquire/Release

The [consistency model](./consistency-models.md) says which reorderings other cores may observe.
Correct concurrent code needs a way to forbid the ones it cannot tolerate, at exactly the points
where it matters, without paying for order everywhere. CPUs offer two tools: **fences** (barriers),
which order everything on one side against everything on the other, and **acquire/release**
accesses, which attach a one-directional order to a single load or store. Acquire/release is the
pattern behind every lock, every publish-a-pointer, and most lock-free structures.

**Prerequisites:** [Consistency Models](./consistency-models.md).

## Fences: ordering everything across a point

A **full fence** makes every memory access before it visible (or performed) before any access after
it. For the store-buffer case, that means the store buffer drains before the next load. Narrower
fences order only some kinds of access.

| Fence | Orders | x86-64 | AArch64 |
|---|---|---|---|
| Full | All loads and stores before vs after | `mfence`, or any `lock`-prefixed instruction | `DMB ISH` |
| Store-store | Stores before vs stores after | `sfence` (needed only for non-temporal stores; normal stores are already ordered) | `DMB ISHST` |
| Load-load and load-store | Loads before vs loads and stores after | not needed: TSO keeps these | `DMB ISHLD` |

Sources: Intel SDM Vol. 2 (`MFENCE`, `SFENCE`, `LFENCE` entries) and Vol. 3A Memory Ordering; Arm ARM
for A-profile, `DMB` instruction and its option field. `ISH` means "inner shareable", the domain
containing all the cores running one operating system.

`lfence` on x86 is mostly not an ordering tool for normal memory: TSO already keeps loads in order.
It is documented as waiting for earlier instructions to complete locally, which is why it is used as
a [speculation barrier](../superscalar-and-out-of-order/speculative-execution-and-spectre.md).

## Acquire and release

- A **release** store: no earlier load or store of this core may be reordered after it.
- An **acquire** load: no later load or store of this core may be reordered before it.

If one thread does a release store to a variable and another thread's acquire load **reads that
value**, then everything the first thread did before the release is visible to the second thread
after the acquire. The pair forms a one-way gate.

<Diagram title="Release-acquire pairing" accent="violet" caption="Ordering flows only through the pair. Accesses after the release, or before the acquire, may still move across it.">
  <DiagramRow>
    <DiagramGroup label="Producer">
      <DiagramNode title="payload = 42">Plain store, may not sink below the release.</DiagramNode>
      <DiagramNode title="store-release ready = 1" accent>Gate closes behind earlier accesses.</DiagramNode>
    </DiagramGroup>
    <DiagramArrow direction="right" label="consumer reads 1" />
    <DiagramGroup label="Consumer">
      <DiagramNode title="load-acquire ready" accent>Later accesses may not rise above it.</DiagramNode>
      <DiagramNode title="read payload">Guaranteed to see 42.</DiagramNode>
    </DiagramGroup>
  </DiagramRow>
</Diagram>

A lock is the same thing: acquiring a mutex is an acquire, releasing it is a release, so the next
owner sees everything the previous owner wrote inside the critical section. How the atomic
read-modify-write at the heart of a lock works is on
[Atomic Operations in Hardware](../atomic-operations-in-hardware.md).

## Worked example: the same C on two ISAs

The publish pattern from the previous page, fixed with C11 atomics:

```c title="mp.c"
#include <stdatomic.h>

int payload;
atomic_int ready;

void producer(void) {
    payload = 42;
    atomic_store_explicit(&ready, 1, memory_order_release);
}

int consumer(void) {
    while (!atomic_load_explicit(&ready, memory_order_acquire)) { }
    return payload;
}

void store_seq_cst(void) { atomic_store(&ready, 1); }
void fence_full(void) { atomic_thread_fence(memory_order_seq_cst); }
```

Compiled with Clang 21 at `-O2` (address setup and labels trimmed):

<Tabs groupId="isa">
<TabItem value="x86" label="x86-64">

```text
producer:       movl  $42, payload(%rip)
                movl  $1, ready(%rip)          # release store: plain mov
consumer:  .L:  movl  ready(%rip), %eax        # acquire load: plain mov
                testl %eax, %eax
                je    .L
                movl  payload(%rip), %eax
store_seq_cst:  movl  $1, %eax
                xchgl %eax, ready(%rip)        # seq_cst store: locked xchg
fence_full:     lock orl $0, -64(%rsp)         # full fence: a locked no-op
```

</TabItem>
<TabItem value="arm" label="AArch64">

```text
producer:       str   w9, [x8]                 # payload = 42
                stlr  w10, [x8]                # release store: STLR
consumer:  .L:  ldar  w9, [x8]                 # acquire load: LDAR
                cbz   w9, .L
                ldr   w0, [x8]                 # payload
store_seq_cst:  stlr  w8, [x9]                 # seq_cst store: also STLR
fence_full:     dmb   ish                      # full fence
```

</TabItem>
</Tabs>

<Walkthrough title="Reading the two listings" accent="violet">
  <Step title="Release and acquire on x86 cost nothing">

TSO already keeps store-store and load-load order, so a release store and an acquire load are
<StepChange>plain `mov`s</StepChange>. The atomics still matter on x86: they stop the *compiler*
from reordering or caching the accesses.

  </Step>
  <Step title="On AArch64 they are dedicated instructions">

`STLR` and `LDAR` carry the ordering on the access itself, so no separate `DMB` is needed. That is
cheaper than a full barrier: only the necessary direction is constrained.

  </Step>
  <Step title="Sequentially consistent store">

On x86 a `seq_cst` store must also stop the store-load reordering (SB), so it becomes a locked
<StepChange>`xchg`</StepChange>, which drains the store buffer. On AArch64 `STLR` plus `LDAR` are
defined to be sequentially consistent with each other, so `STLR` is enough.

  </Step>
  <Step title="Full fence">

x86 compilers prefer a locked no-op on the stack to `mfence`; both are full fences. AArch64 uses
<StepChange>`DMB ISH`</StepChange>.

  </Step>
</Walkthrough>

Write the portable C or C++ atomics, not the instructions: the compiler picks the cheapest correct
sequence per target, and also stops its own reorderings. The language-level rules (happens-before,
the six memory orders) are on
[Atomics and Fences in C++](../../../programming/cpp/11-concurrency-and-memory-model/02-atomics-and-fences.md);
the Linux kernel's own barrier API is on
[Memory Ordering and Barriers](../../../linux/09-concurrency-and-locking/memory-ordering-and-barriers.md).

## Misconceptions

- **"A fence makes other cores see my store immediately."** A fence orders this core's accesses; it
  does not push data to anyone. Ordering is only useful paired with a matching load on the other side.
- **"Acquire/release on one side is enough."** A release store with a plain (relaxed) load on the
  reader orders nothing for the reader. Both halves are required.
- **"Release/acquire gives full sequential consistency."** It does not stop SB: a release store
  followed by an acquire load of another variable may still be reordered. Use `seq_cst` or a full
  fence for that pattern.

## Recall

<Arrange title="Match the C11 operation to its x86-64 instruction (Clang 21 -O2)" slots={["Release store", "seq_cst store", "seq_cst fence"]} items={["plain mov", "xchg (implicitly locked)", "lock or $0 to the stack"]} />

<Arrange title="Match the C11 operation to its AArch64 instruction" slots={["Release store", "Acquire load", "seq_cst fence", "Plain store"]} items={["STLR", "LDAR", "DMB ISH", "STR"]} />

<Recall
  invariant="A release store and an acquire load that reads its value form a gate: everything before the release is visible after the acquire. Order exists only where both halves pair."
  costs={[["x86 release / acquire", "plain mov"], ["x86 seq_cst store or full fence", "locked instruction, drains store buffer"], ["AArch64 release / acquire", "STLR / LDAR"], ["AArch64 full fence", "DMB ISH"]]}
  reachFor="Publishing data to another thread through a flag or pointer, or reasoning about what a mutex actually guarantees."
  trap="Using release/acquire for a Dekker-style 'set my flag, read yours' handshake. That is SB, and only seq_cst or a full fence forbids it." />

## References

- Intel SDM Vol. 2: `MFENCE`, `SFENCE`, `LFENCE`, `XCHG`, `LOCK` entries; Vol. 3A, Memory Ordering (locked instructions have a total order).
- Arm, [Arm Architecture Reference Manual for A-profile architecture](https://developer.arm.com/documentation/ddi0487/latest): `DMB`, `LDAR`, `STLR`, and the ordering of Load-Acquire and Store-Release.
- ISO/IEC 9899:2011 section 7.17 (`<stdatomic.h>`, memory orders).
- Listings produced with Clang 21.1.8 `-O2`, targets `x86_64-linux-gnu` and `aarch64-linux-gnu`.
- J. Preshing, ["Memory Barriers Are Like Source Control Operations"](https://preshing.com/20120710/memory-barriers-are-like-source-control-operations/): an intuition for the barrier kinds.

## Related Pages

- [Atomic Operations in Hardware](../atomic-operations-in-hardware.md): read-modify-write instructions, which carry ordering of their own.
- [Cache Coherence and MESI](../../memory-hierarchy/cache-coherence-and-mesi.md): how a line moves between cores underneath all of this.
