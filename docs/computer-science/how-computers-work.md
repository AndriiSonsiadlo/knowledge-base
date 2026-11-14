---
id: how-computers-work
title: How Computers Work — A Mental Model
sidebar_label: How Computers Work
sidebar_position: 0
tags: [computer-science, overview, von-neumann, abstraction]
---

# How Computers Work — A Mental Model


A computer is a stack of **abstraction layers**. Each layer hides the complexity of the one below
it and exposes a simpler interface to the one above it. You write a Python loop; underneath, a CPU
core is fetching binary instructions from RAM tens of millions of times per second, moving bytes
between registers, caches, and buses. Understanding computer science at a "senior engineer" level
means being able to move up and down this stack on demand — to know which layer is responsible when
something is slow, wrong, or insecure.

The stack is easiest to learn bottom-up, closest to silicon first, because the physical constraints
of hardware (speed of light, energy per bit, physical proximity) are what *cause* the software
abstractions above them to exist.

## Core Concepts

**The stored-program (von Neumann) model.** Almost every general-purpose computer today follows the
same idea: instructions and data live in the *same* memory, as numbers, and a processor executes
them by repeatedly fetching the next instruction, decoding what it means, and executing it.

| Concept | Definition |
|---|---|
| Von Neumann architecture | One shared memory for code and data; instructions execute sequentially unless a branch changes the flow. |
| Harvard architecture | Separate memory/buses for code and data (common inside CPU caches and microcontrollers) — avoids one bottleneck, at the cost of complexity. |
| Abstraction layer | A boundary that hides implementation detail behind a stable interface (e.g., "write a byte to this address" hides DRAM refresh cycles). |
| Instruction | A single operation a CPU can execute, encoded as bits (e.g., "add register 1 and register 2"). |

### One memory for code and data

<Figure src="/img/cs/cpu-architecture/von-neumann.png"
        alt="Von Neumann architecture: a control unit and arithmetic logic unit inside the CPU, connected to a single memory unit and to input and output devices"
        caption="The von Neumann model every mainstream CPU still follows: one memory holding both instructions and data, a control unit that sequences, and an ALU that computes."
        source="Wikimedia Commons" href="https://commons.wikimedia.org/wiki/File:Von_Neumann_Architecture.svg"
        license="CC BY-SA 3.0" />

The single detail that matters most here is that **instructions and data share one memory**. That is
what makes programs storable, compilers possible, and self-modifying code (and buffer-overflow
exploits) conceivable — and it is also the origin of the *von Neumann bottleneck*, the single path
to memory that the entire [memory hierarchy](./memory-hierarchy/the-memory-hierarchy.md) exists to widen.

## Mechanism: The Layer Stack

```mermaid
flowchart TB
    APP["Applications (browsers, databases, ML models)"]
    OS["Operating System (processes, scheduling, virtual memory)"]
    ISA["Instruction Set Architecture (the CPU's machine language)"]
    UARCH["Microarchitecture (pipelining, caches, branch prediction)"]
    DIGITAL["Digital Logic (gates, registers, ALU built from transistors)"]
    PHYS["Physical Devices (transistors, RAM cells, NAND flash, wires)"]

    APP --> OS --> ISA --> UARCH --> DIGITAL --> PHYS
```

Each downward arrow is a translation: your Python/C++ code compiles to machine instructions (ISA),
which a specific chip design (microarchitecture) executes using logic gates, built out of physical
transistors. Data doesn't just sit still — it constantly moves between the CPU, memory, storage, and
network, which is why buses and I/O get their own section.

## Edge Cases & Pitfalls

:::warning[Don't skip layers when debugging]
A slow SQL query, a segfault, and a dropped network packet all *look* like application bugs but are
frequently caused by the layer underneath (a missing index, a stack overflow, a misconfigured MTU).
Knowing the stack lets you jump to the right layer instead of guessing at the top one.
:::

- Treating "the computer" as a single black box instead of a layered system is the most common gap
  between junior and senior engineers — performance and correctness bugs usually live at a layer
  boundary (cache miss, syscall, page fault, network retransmit).
- Abstractions leak. Virtual memory looks like infinite, contiguous RAM until you page-fault to disk
  and your "simple" array access takes 100,000x longer.

## References

- Patterson & Hennessy, *Computer Organization and Design* (RISC-V/ARM/x86 editions) — the standard
  textbook this section's structure is loosely modeled on.
- Randal E. Bryant & David R. O'Hallaron, *Computer Systems: A Programmer's Perspective*.

### Books & Videos

- **[nand2tetris.org](https://www.nand2tetris.org/)** — "Build a Modern Computer from First
  Principles" (also on Coursera as *From Nand to Tetris*). Builds a full computer, from logic gates
  up to a working OS, in 12 hands-on projects — the single best practical companion to this section.
- **Ben Eater**, [Building an 8-bit breadboard computer!](https://www.youtube.com/playlist?list=PLowKtXNTBypGqImE405J2565dvjafglHU)
  — a from-scratch hardware build on breadboards that makes the abstraction layers in the diagram
  above physically visible (clock, registers, ALU, memory, control logic).
- Charles Petzold, *Code: The Hidden Language of Computer Hardware and Software* — a very accessible,
  non-textbook narrative covering the same bottom-up journey (switches → logic → CPU → software).

## Related Pages

- [Data Representation](/knowledge-base/docs/computer-science/data-representation)
- [CPU & Processor Architecture](/knowledge-base/docs/computer-science/cpu-architecture)
- [Operating Systems](/knowledge-base/docs/computer-science/operating-systems)
