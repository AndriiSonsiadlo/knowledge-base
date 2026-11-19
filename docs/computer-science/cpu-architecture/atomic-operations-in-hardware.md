---
id: atomic-operations-in-hardware
title: Atomic Operations in Hardware
sidebar_label: Atomic Operations
sidebar_position: 10
tags: [computer-science, cpu-architecture, concurrency, atomics, cas, ll-sc]
---

# Atomic Operations in Hardware

`counter++` looks like one operation. To the CPU it is three: load the value, add one, store it back.
Between any two of those steps another core can do the same three steps on the same memory, and one
of the increments is lost. Locks, reference counts, and every lock-free data structure need a way to
make a read-modify-write **atomic**: no other core can observe or interfere with the state between
the read and the write. This page shows how hardware provides that, with one instruction on x86 and
a retry loop on classic Arm, and why the cost is paid in cache-line ownership rather than in the
instruction itself.

**Prerequisites:** [Cache Coherence and MESI](../memory-hierarchy/cache-coherence-and-mesi.md)
(cache lines, exclusive ownership), [Why Memory Reordering Happens](./memory-ordering/why-reordering-happens.md).

## The lost update

<Simulator title="Two cores increment the same counter" accent="green" caption="Each core runs load, add, store on a counter that starts at 0. Choose how their steps interleave." params={[
  { id: "s", label: "Interleaving", value: "bad", options: [
    { value: "seq", label: "Core 0 finishes, then Core 1" },
    { value: "bad", label: "Both load before either stores" },
    { value: "late", label: "Core 1 loads after Core 0 adds, before it stores" },
    { value: "atomic", label: "Both use an atomic fetch-add" },
  ] },
]}>
  {({ s }) => {
    const plans = {
      seq: [["0", "load 0"], ["0", "add: 1"], ["0", "store 1"], ["1", "load 1"], ["1", "add: 2"], ["1", "store 2"]],
      bad: [["0", "load 0"], ["1", "load 0"], ["0", "add: 1"], ["1", "add: 1"], ["0", "store 1"], ["1", "store 1"]],
      late: [["0", "load 0"], ["0", "add: 1"], ["1", "load 0"], ["0", "store 1"], ["1", "add: 1"], ["1", "store 1"]],
      atomic: [["0", "lock xadd: 0 to 1, line held exclusive"], ["1", "lock xadd: waits for the line, then 1 to 2"]],
    };
    const steps = plans[s];
    const final = s === "seq" || s === "atomic" ? 2 : 1;
    return (
      <div>
        <ol style={{ margin: "0 0 0.75rem", paddingLeft: "1.25rem", fontSize: "0.9rem" }}>
          {steps.map(([c, t], i) => <li key={i}><strong>Core {c}</strong>: <code>{t}</code></li>)}
        </ol>
        <SimBars items={[{ label: "Final counter", value: final, max: 2, highlight: final !== 2, format: (v) => `${v} (expected 2)` }]} />
      </div>
    );
  }}
</Simulator>

The program below runs the same race for real. The `volatile` keeps the compiler from merging the
loop into one addition, so each iteration really does load, add and store.

```c title="cnt.c"
/* Two threads each increment a shared counter 1,000,000 times. Build: gcc -O1 -pthread cnt.c */
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>

#define N 1000000
static volatile long plain;      /* volatile: forces a real load and store each time */
static atomic_long counted;

static void *work(void *arg) {
    (void)arg;
    for (int i = 0; i < N; ++i) {
        plain = plain + 1;                      /* load, add, store: three steps */
        atomic_fetch_add(&counted, 1);          /* one indivisible read-modify-write */
    }
    return NULL;
}

int main(void) {
    pthread_t a, b;
    pthread_create(&a, NULL, work, NULL);
    pthread_create(&b, NULL, work, NULL);
    pthread_join(a, NULL);
    pthread_join(b, NULL);
    printf("plain:  %ld (expected %d)\n", plain, 2 * N);
    printf("atomic: %ld\n", atomic_load(&counted));
    return 0;
}
```

```text
plain:  1521518 (expected 2000000)
atomic: 2000000
```

(One run, GCC 15.2 `-O1`, Intel Core i5-12600KF. The plain count differs every run; the atomic count
never does.)

## Atomic is not the same as ordered

Three properties are easy to conflate:

- **Atomicity**: no other core can see the read-modify-write half done.
- **Ordering**: when the operation becomes visible relative to *other* loads and stores. An atomic
  can be relaxed (atomic, no ordering) or carry acquire, release, or full ordering; see
  [Fences and Acquire/Release](./memory-ordering/fences-and-acquire-release.md).
- **Interrupts on this core**: irrelevant. The instruction either completed or did not.

## How x86 does it: one locked instruction

x86-64 has read-modify-write instructions on memory (`add`, `xadd`, `cmpxchg`, `xchg`). The `lock`
prefix makes them atomic (`xchg` with memory is locked implicitly). Intel SDM Vol. 3A ("Locked
Atomic Operations") describes how: for a cacheable, aligned operand, the processor does not lock the
bus but locks the **cache line**. It obtains the line in exclusive state through the normal
coherence protocol and holds it until the write is done; any other core asking for the line waits.

The exception is a **split lock**: an operand that straddles two cache lines. Coherence cannot own
two lines as one, so the processor falls back to asserting a bus lock, which stalls memory traffic
for every core. Naturally aligned atomics never split.

## How Arm does it: load-exclusive and store-exclusive

Classic AArch64 (Armv8.0) has no read-modify-write on memory. It offers a pair instead:

1. `LDXR` loads the value and sets the core's **exclusive monitor** on that address.
2. The core computes the new value in registers.
3. `STXR` stores only if the monitor is still set, and writes a status: 0 for success, 1 for failure.
   Any write by another core to the location clears the monitor. So can other events (an exception,
   an eviction), so `STXR` may fail with no real conflict.
4. On failure, loop back to step 1.

This scheme is called **load-linked/store-conditional (LL/SC)**; RISC-V's `lr`/`sc` are the same idea.
Armv8.1 added the **LSE** (Large System Extensions) single-instruction atomics, `LDADD`, `CAS` and
friends, which behave like x86's locked instructions and scale better under contention.

## Worked example: one fetch-add, three ways

`atomic_fetch_add_explicit(p, 1, memory_order_relaxed)`, compiled by Clang 21 at `-O2`:

<Tabs groupId="atomics-isa">
<TabItem value="x86" label="x86-64">

```text
add:    movl   $1, %eax
        lock xaddq %rax, (%rdi)     # one instruction; returns the old value in rax
        retq
```

</TabItem>
<TabItem value="v80" label="AArch64 v8.0 (LL/SC)">

```text
add:    mov    x8, x0
.retry: ldxr   x0, [x8]             # load, arm the exclusive monitor
        add    x9, x0, #1
        stxr   w10, x9, [x8]        # store if still exclusive; w10 = 0 on success
        cbnz   w10, .retry          # someone interfered (or spurious): try again
        ret
```

</TabItem>
<TabItem value="lse" label="AArch64 v8.1 (LSE)">

```text
add:    mov    w8, #1
        ldadd  x8, x0, [x0]         # single atomic add; old value in x0
        ret
```

</TabItem>
</Tabs>

## Compare-and-swap and the instruction menu

| Operation | Effect | x86-64 | AArch64 (LSE) |
|---|---|---|---|
| Exchange | Write new value, return old | `xchg` | `SWP` |
| Fetch-and-add | Add, return old | `lock xadd` | `LDADD` |
| Compare-and-swap (CAS) | If value == expected, write new; return what was there | `lock cmpxchg` | `CAS` |
| Double-width CAS | CAS on two adjacent words | `lock cmpxchg16b` | `CASP` |

CAS is the general tool: any read-modify-write can be written as "read, compute, CAS, retry if
someone changed it". Herlihy (1991) proved CAS (and LL/SC) can implement any wait-free object for any
number of threads, while test-and-set and fetch-and-add cannot.

**ABA.** CAS compares values, not history. If a location goes A → B → A between your read and your
CAS, the CAS succeeds though the world changed (for example, a freed node was reused at the same
address). Fixes: pair the value with a version counter and use double-width CAS, or defer freeing
memory until no thread can still hold the old value (the approach of RCU and hazard pointers).

## Contention is a cache-line problem

The instruction is cheap when its core already owns the line exclusively. When several cores update
the same line, each operation must first pull the line away from the previous owner, invalidating its
copy. The cost is that ownership transfer, and it grows with how many cores want the line and how
far apart they are (same socket or across sockets).

<Diagram flow title="One shared counter, two cores" accent="green" caption="The line bounces. Every increment pays a coherence transfer, so a single global counter does not scale with core count.">
  <DiagramNode icon="cpu" title="Core 0: lock xadd">Requests the line exclusive; Core 1's copy is invalidated.</DiagramNode>
  <DiagramArrow label="line moves" />
  <DiagramNode icon="layers" title="Cache line with the counter" accent>Exactly one owner at a time.</DiagramNode>
  <DiagramArrow label="line moves back" />
  <DiagramNode icon="cpu" title="Core 1: lock xadd">Requests it exclusive; Core 0's copy is invalidated.</DiagramNode>
</Diagram>

The fix is structural: give each core its own counter on its own line and sum them when needed
(per-CPU counters), so the common case touches only a line the core already owns.

## Misconceptions

- **"`lock` locks the whole memory bus."** Only for split locks or uncacheable memory. Normally it
  holds one cache line.
- **"Atomic means correctly ordered."** A relaxed atomic is atomic and unordered. Ordering is a
  separate choice.
- **"`volatile` makes `x++` atomic."** It forces a real load and store; it does not make them one
  indivisible step. The program above uses `volatile` and still loses updates.
- **"An STXR failure means another core wrote the value."** It may be spurious; LL/SC code always loops.

## Recall

<Arrange title="Order the LL/SC increment" items={["LDXR: load and arm the exclusive monitor", "Add one in a register", "STXR: store only if still exclusive", "Check the status register", "Loop back to LDXR if it failed"]} />

<Recall
  invariant="An atomic read-modify-write holds the cache line exclusively (x86 lock, Arm LSE) or retries until no one interfered (LL/SC). No other core sees the middle."
  costs={[["Atomic on a line this core owns", "cheap"], ["Contended atomic", "a coherence transfer per operation"], ["Split lock", "bus lock: stalls every core"]]}
  reachFor="Implementing counters, reference counts, and locks; explaining why a global counter scales badly."
  trap="Reaching for an atomic counter shared by all cores in a hot path. Correct, but every update bounces one cache line." />

## References

- Intel SDM Vol. 3A, chapter "Multiple-Processor Management", section "Locked Atomic Operations": cache locking, split locks, implicitly locked instructions.
- Arm Architecture Reference Manual for A-profile: exclusive monitors (`LDXR`/`STXR`), and the LSE atomic instructions (`LDADD`, `CAS`, `SWP`).
- M. Herlihy, "Wait-Free Synchronization", *ACM TOPLAS* 13(1), 1991.
- P. McKenney, [*Is Parallel Programming Hard, And, If So, What Can You Do About It?*](https://mirrors.edge.kernel.org/pub/linux/kernel/people/paulmck/perfbook/perfbook.html), chapters 3 and 5 (hardware costs, counting).
- Listings: Clang 21.1.8 `-O2` for `x86_64`, `aarch64 -march=armv8-a -mno-outline-atomics`, and `-march=armv8.1-a`.

## Related Pages

- [Atomics and Refcounts in Linux](../../linux/09-concurrency-and-locking/atomics-and-refcounts.md): the kernel's atomic API built on these instructions.
- [Atomics and Fences in C++](../../programming/cpp/11-concurrency-and-memory-model/02-atomics-and-fences.md): the language interface.
