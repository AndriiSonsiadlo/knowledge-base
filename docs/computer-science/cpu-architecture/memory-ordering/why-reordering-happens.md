---
id: why-reordering-happens
title: Why Memory Reordering Happens
sidebar_label: Why Reordering Happens
sidebar_position: 1
tags: [computer-science, cpu-architecture, concurrency, memory-model, store-buffer]
---

# Why Memory Reordering Happens

Inside one thread, the CPU always appears to run your loads and stores in program order: the
[reorder buffer](../superscalar-and-out-of-order/out-of-order-execution.md) guarantees it. Another
core watching the same memory gets no such guarantee. It can see your stores in a different order
from the one you wrote, or see your load happen "before" a store that precedes it in your code.
Nothing is broken when this happens. It is the price of two optimizations every fast system makes:
the CPU's store buffer and the compiler's freedom to rearrange code. This page shows both, with a
test you can run, so that the rules on the next pages have something concrete to explain.

**Prerequisites:** [Out-of-Order Execution](../superscalar-and-out-of-order/out-of-order-execution.md),
[Multicore and Parallelism](../multicore-and-parallelism.md) (several cores sharing memory).

## The model everyone assumes: sequential consistency

Lamport (1979) defined **sequential consistency (SC)**: the result of any execution is as if all
cores' operations were executed in some single order, and each core's operations appear in that
order in program order. Put simply, shuffle the cores' instruction streams together like cards, but
never reorder cards from the same hand. This is what most people picture when they think about
threads.

No mainstream CPU implements SC by default, because SC forbids the store buffer.

## The store buffer

A store has to gain write ownership of its cache line before it can update the cache (see
[cache coherence](../../memory-hierarchy/cache-coherence-and-mesi.md)), and that can take a long
time if another core holds the line. Rather than stall, each core puts retired stores into a private
**store buffer** and moves on. The buffer drains to the cache in the background. The core's own later
loads check the store buffer first, so the core always sees its own stores. Other cores see a store
only once it has drained.

<Diagram title="Where a store waits" accent="violet" caption="Each core's own loads search its store buffer first. Another core's loads cannot see into it.">
  <DiagramRow>
    <DiagramGroup label="Core 0">
      <DiagramNode icon="cpu" title="Pipeline">Retires x = 1, continues.</DiagramNode>
      <DiagramNode icon="inbox" title="Store buffer" accent>x = 1 (not yet visible)</DiagramNode>
    </DiagramGroup>
    <DiagramGroup label="Core 1">
      <DiagramNode icon="cpu" title="Pipeline">Retires y = 1, continues.</DiagramNode>
      <DiagramNode icon="inbox" title="Store buffer" accent>y = 1 (not yet visible)</DiagramNode>
    </DiagramGroup>
  </DiagramRow>
  <DiagramArrow label="drain later" />
  <DiagramNode icon="layers" title="Coherent caches and memory">x = 0, y = 0 until the buffers drain</DiagramNode>
</Diagram>

## The store-buffering litmus test

A **litmus test** is a tiny two-thread program with a question: is this outcome possible? The
classic one is called SB (store buffering). `x` and `y` start at 0.

| Core 0 | Core 1 |
|---|---|
| `x = 1` | `y = 1` |
| `r1 = y` | `r2 = x` |

Under SC, at least one store comes first in the single order, so at least one load sees 1:
`r1 == 0 && r2 == 0` is impossible. With store buffers it is easy. Choose when each store drains and
see what each load returns.

<Simulator title="Store buffering, step by step" accent="violet" caption="Each core does its store, then its load. A store is visible to the other core only after it drains. A full fence between store and load forces the drain first." params={[
  { id: "d0", label: "Core 0's x = 1 drains", value: "late", options: [{ value: "early", label: "before Core 1 loads x" }, { value: "late", label: "after Core 1 loads x" }] },
  { id: "d1", label: "Core 1's y = 1 drains", value: "late", options: [{ value: "early", label: "before Core 0 loads y" }, { value: "late", label: "after Core 0 loads y" }] },
  { id: "fence", label: "Fence between store and load", value: "none", options: [{ value: "none", label: "None" }, { value: "full", label: "Full fence on both cores" }] },
]}>
  {({ d0, d1, fence }) => {
    const f = fence === "full";
    const r2 = f || d0 === "early" ? 1 : 0;
    const r1 = f || d1 === "early" ? 1 : 0;
    const both = r1 === 0 && r2 === 0;
    return (
      <div>
        <div style={{ overflowX: "auto" }}><table style={{ fontSize: "0.9rem", display: "table", width: "100%" }}>
          <thead><tr><th>Step</th><th>Core 0</th><th>Core 1</th></tr></thead>
          <tbody>
            <tr><td>1</td><td><code>x = 1</code> into store buffer</td><td><code>y = 1</code> into store buffer</td></tr>
            {f && <tr><td>2</td><td>fence: wait until x = 1 drains</td><td>fence: wait until y = 1 drains</td></tr>}
            <tr><td>{f ? 3 : 2}</td><td><code>r1 = y</code> reads <strong>{r1}</strong>{!f && (d1 === "early" ? " (y drained already)" : " (y still in Core 1's buffer)")}</td><td><code>r2 = x</code> reads <strong>{r2}</strong>{!f && (d0 === "early" ? " (x drained already)" : " (x still in Core 0's buffer)")}</td></tr>
          </tbody>
        </table></div>
        <p style={{ margin: "0.75rem 0 0" }}>
          Outcome <code>r1 = {r1}, r2 = {r2}</code>: {both ? <strong>impossible under sequential consistency, but produced by store buffers.</strong> : "also possible under sequential consistency."}
        </p>
      </div>
    );
  }}
</Simulator>

From Core 0's point of view, its load of `y` has been performed before its own earlier store to `x`
became visible. That is a **store-load reordering**, and it is the one reordering every common CPU
allows, x86 included.

## Run it on real hardware

The program below runs the SB test a million times on two threads. The accesses are C11 relaxed
atomics, which compile to plain `mov` instructions on x86-64 and tell the compiler not to reorder or
merge them. The optional fence is `atomic_thread_fence(memory_order_seq_cst)`, which GCC 15.2
compiles to `lock orq $0, (%rsp)` on x86-64, a locked instruction that drains the store buffer.

```c title="sb.c"
/* Store-buffering litmus test on x86-64. Build: gcc -O2 -pthread sb.c */
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>

#define ROUNDS 1000000
static atomic_int x, y, go0, go1, done0, done1;
static int r1, r2;
static int use_fence;

static void *core0(void *arg) {
    (void)arg;
    for (int i = 0; i < ROUNDS; ++i) {
        while (atomic_load(&go0) != i + 1) {}          /* wait for round start */
        atomic_store_explicit(&x, 1, memory_order_relaxed);
        if (use_fence) atomic_thread_fence(memory_order_seq_cst);  /* full fence */
        r1 = atomic_load_explicit(&y, memory_order_relaxed);
        atomic_store(&done0, i + 1);
    }
    return NULL;
}

static void *core1(void *arg) {
    (void)arg;
    for (int i = 0; i < ROUNDS; ++i) {
        while (atomic_load(&go1) != i + 1) {}
        atomic_store_explicit(&y, 1, memory_order_relaxed);
        if (use_fence) atomic_thread_fence(memory_order_seq_cst);
        r2 = atomic_load_explicit(&x, memory_order_relaxed);
        atomic_store(&done1, i + 1);
    }
    return NULL;
}

int main(int argc, char **argv) {
    use_fence = argc > 1;
    pthread_t t0, t1;
    pthread_create(&t0, NULL, core0, NULL);
    pthread_create(&t1, NULL, core1, NULL);
    long both_zero = 0;
    for (int i = 0; i < ROUNDS; ++i) {
        atomic_store(&x, 0);
        atomic_store(&y, 0);
        atomic_store(&go0, i + 1);                        /* release both threads */
        atomic_store(&go1, i + 1);
        while (atomic_load(&done0) != i + 1 || atomic_load(&done1) != i + 1) {}
        if (r1 == 0 && r2 == 0) ++both_zero;
    }
    pthread_join(t0, NULL);
    pthread_join(t1, NULL);
    printf("%s: r1 == 0 && r2 == 0 in %ld of %d rounds\n",
           use_fence ? "with fence" : "no fence", both_zero, ROUNDS);
    return 0;
}
```

```bash
gcc -O2 -pthread sb.c -o sb && ./sb && ./sb fence
```

```text
no fence: r1 == 0 && r2 == 0 in 112487 of 1000000 rounds
with fence: r1 == 0 && r2 == 0 in 0 of 1000000 rounds
```

That output is from one run on an Intel Core i5-12600KF under WSL2. The count without the fence
varies from run to run and machine to machine (it depends on timing); what matters is that it is
not zero, and that with the fence it is.

## The compiler reorders too

The CPU is not the only source. A compiler optimizes each thread as if no one else is watching,
because for ordinary variables the language lets it assume so. It may keep a variable in a register
instead of reloading it, move a load out of a loop, or swap two stores to different variables.

```c title="spin.c (fragment)"
int ready;                /* plain int, not atomic */

void wait_for_ready(void) {
    while (!ready) { }    /* nothing in this loop says another thread writes ready */
}
```

GCC 15.2 at `-O2` loads `ready` once and, if it was 0, jumps to an empty infinite loop: nothing in
this thread changes `ready`, so it never reloads it. Clang 21 at `-O2` deletes the loop entirely and
returns, because C11 (6.8.5p6) lets it assume such a side-effect-free loop terminates. In C11 and C++11, two threads accessing the same non-atomic variable without
synchronization, at least one writing, is a **data race**, and a data race is undefined behaviour.
The fix is the same tool as for the CPU: declare the shared variable atomic, which constrains both
the compiler and, through the instructions it emits, the CPU. The language rules are covered in
[The C++ Memory Model](../../../programming/cpp/11-concurrency-and-memory-model/01-cpp-memory-model.md).

## Misconceptions

- **"x86 is strongly ordered, so this cannot happen on x86."** x86 forbids most reorderings but
  allows exactly this one. The test above is x86 hardware.
- **"`volatile` fixes it."** In C and C++, `volatile` stops the compiler from removing or merging the
  accesses, but it emits no fence and does not make the access atomic. The SB outcome still occurs.
- **"Reordering means the core executed the instructions in the wrong order."** Not necessarily. Here
  the core executed them in order; the store simply became visible to others later than the load
  read memory.

## Recall

<Arrange title="Match each source of reordering to what stops it" slots={["Store waiting in the store buffer", "Compiler keeping a value in a register", "Data race on a plain variable"]} items={["A full fence (on x86, mfence or a locked instruction)", "An atomic access, or a compiler barrier", "Make the variable atomic or protect it with a lock"]} />

<Recall
  invariant="A core sees its own stores immediately; other cores see them only after the store buffer drains. A later load to another address can complete in between."
  costs={[["Store-load reordering", "allowed on x86, Arm, RISC-V"], ["Full fence", "waits for the store buffer to drain"], ["Data race on a non-atomic", "undefined behaviour in C11/C++11"]]}
  reachFor="Explaining how Dekker-style flag code (set my flag, then read yours) fails on real multicore hardware."
  trap="Testing lock-free code on one machine and concluding it is correct. The bad outcome may need a different timing, or a weaker CPU, to appear." />

## References

- L. Lamport, "How to Make a Multiprocessor Computer That Correctly Executes Multiprocess Programs", *IEEE Transactions on Computers* C-28(9), 1979.
- P. Sewell, S. Sarkar, S. Owens, F. Zappa Nardelli, M. Myreen, ["x86-TSO: A Rigorous and Usable Programmer's Model for x86 Multiprocessors"](https://www.cl.cam.ac.uk/~pes20/weakmemory/cacm.pdf), CACM 2010: the store-buffer model and the SB test.
- Intel SDM Vol. 3A, chapter "Multiple-Processor Management", section "Memory Ordering": loads may be reordered with older stores to different locations.
- ISO/IEC 9899:2011 section 5.1.2.4 (data races) and 6.8.5p6 (loops assumed to terminate).

## Related Pages

- [Consistency Models](./consistency-models.md): exactly which reorderings x86 and Arm allow.
- [Fences and Acquire/Release](./fences-and-acquire-release.md): how to forbid the ones you cannot tolerate.
