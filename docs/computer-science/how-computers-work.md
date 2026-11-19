---
id: how-computers-work
title: How Computers Work — A Mental Model
sidebar_label: How Computers Work
sidebar_position: 0
tags: [computer-science, overview, von-neumann, abstraction]
---

export const LAYERS = {
  source: {
    name: "Source code",
    form: "int add(int a, int b) { return a + b; }",
    who: "You. The compiler reads this text.",
    hides: "Registers, encodings, and which instruction does the work.",
  },
  asm: {
    name: "Assembly (ISA)",
    form: "lea eax, [rdi+rsi]\nret",
    who: "The compiler (GCC 15.2, -O2, x86-64). The ISA defines what these instructions mean.",
    hides: "How the chip executes them, how long each takes.",
  },
  machine: {
    name: "Machine code",
    form: "8d 04 37\nc3",
    who: "The assembler. These bytes sit in memory next to your data.",
    hides: "Nothing about meaning: the CPU decodes these exact bytes.",
  },
  uarch: {
    name: "Microarchitecture",
    form: "fetch -> decode -> rename -> execute on an ALU port -> retire",
    who: "One specific chip design (Intel and AMD cores differ here, same ISA).",
    hides: "Gates and wires. You see this layer only through timing.",
  },
  logic: {
    name: "Digital logic",
    form: "32 one-bit full adders: sum = a XOR b XOR carry_in",
    who: "Circuit designers, from gates and flip-flops.",
    hides: "Voltages, transistor sizes, clock distribution.",
  },
  device: {
    name: "Physical devices",
    form: "transistors switching between two voltage levels",
    who: "Physics and the fab process.",
    hides: "Nothing: this is the bottom.",
  },
};

# How Computers Work — A Mental Model

You type `a + b` and a number appears. Between those two events, the same intent is rewritten
five times: into machine instructions, into bytes, into a schedule inside one particular chip, into
a pattern of logic gates, into voltages on transistors. No person holds all of that in mind at
once. Computers are buildable and programmable because each of those rewrites happens at a
boundary called an **abstraction layer**: a layer offers the one above it a small, stable
interface and hides how it meets that promise.

This page gives you that layer map and the one design decision underneath every layer of it, the
stored-program model. Every other page in this section lives on one layer of the map, so knowing
where you are on it is how you know which page answers your question.

## The layer stack

Each layer is a contract. The ISA promises "`add` adds two registers"; it does not say whether the
chip does that in one cycle or three, on which execution unit, or with how many transistors. The
layer below is free to change as long as it keeps the promise, which is why a program compiled
in 2010 still runs on a 2026 x86-64 processor whose internals share almost nothing with the old one.

<Diagram title="The layer stack, top to bottom" caption="Each arrow is a translation done by someone else: a compiler, an assembler, a chip designer, a fab. The highlighted layer, the ISA, is the contract between software and hardware." accent="blue" flow>
  <DiagramNode icon="braces" title="Source code">What you write: C, Python, Rust.</DiagramNode>
  <DiagramArrow label="compiler" />
  <DiagramNode icon="terminal" title="Instruction set architecture (ISA)" accent>The machine language: registers, instructions, memory model. x86-64, Arm64, RISC-V.</DiagramNode>
  <DiagramArrow label="assembler" />
  <DiagramNode icon="binary" title="Machine code">The same instructions as bytes in memory, next to the data.</DiagramNode>
  <DiagramArrow label="fetch and decode" />
  <DiagramNode icon="cpu" title="Microarchitecture">One chip's design: pipelines, caches, branch predictors.</DiagramNode>
  <DiagramArrow label="logic synthesis" />
  <DiagramNode icon="layers" title="Digital logic">Gates, adders, registers, multiplexers.</DiagramNode>
  <DiagramArrow label="fabrication" />
  <DiagramNode icon="zap" title="Physical devices">Transistors, wires, DRAM cells, flash cells.</DiagramNode>
</Diagram>

The operating system is not a row in this picture because it is not between your code and the
CPU. It is ordinary machine code, running with extra privilege, that the hardware calls into when
your program asks for something it may not do itself (read a file, map memory) or when something
happens that your program did not ask for (a timer interrupt, a page fault). The
[Operating Systems](./operating-systems/) folder covers it.

### Walk one addition down the stack

Pick a layer to see what the same `a + b` looks like there, who produces that form, and what the
layer hides from the one above. The assembly and machine code are real output, not illustrations:
`gcc -O2 -fcf-protection=none -c add.c` with GCC 15.2 on x86-64 Linux, disassembled with
`objdump -d -M intel`.

<Simulator title="The same addition at every layer" accent="blue" params={[
  { id: "layer", label: "Layer", value: "source", options: [
    { value: "source", label: "1. Source code" },
    { value: "asm", label: "2. Assembly (ISA)" },
    { value: "machine", label: "3. Machine code" },
    { value: "uarch", label: "4. Microarchitecture" },
    { value: "logic", label: "5. Digital logic" },
    { value: "device", label: "6. Physical devices" },
  ] },
]}>
  {({ layer }) => {
    const L = LAYERS[layer];
    return (
      <div>
        <div className="kb-sim__note">{L.name}</div>
        <pre style={{ margin: "0.4rem 0 0.8rem", whiteSpace: "pre-wrap" }}><code>{L.form}</code></pre>
        <p className="kb-sim__note"><strong>Produced by:</strong> {L.who}</p>
        <p className="kb-sim__note"><strong>Hides from the layer above:</strong> {L.hides}</p>
      </div>
    );
  }}
</Simulator>

Two details are worth noticing. The compiler did not emit an `add` instruction: it used `lea`
(load effective address), an address-arithmetic instruction that happens to compute `rdi + rsi`
into a third register. The ISA contract is about results, so the compiler is free to pick any
instruction that produces the right one. And at the machine-code layer, `lea eax, [rdi+rsi]` is
just the three bytes `8d 04 37`. Nothing marks them as code. That is the next idea.

## The stored-program idea

Early machines were programmed by rewiring them. The design written up by John von Neumann in 1945
(the *First Draft of a Report on the EDVAC*) instead put the program in the same memory as the
data, encoded as numbers. A processor then needs only one loop: read the instruction at the address
in the **program counter (PC)**, work out what it means, do it, move the PC on.

<Figure src="/img/cs/cpu-architecture/von-neumann.png"
        alt="Von Neumann architecture: a control unit and arithmetic logic unit inside the CPU, connected to a single memory unit and to input and output devices"
        caption="The von Neumann model: one memory holding both instructions and data, a control unit that sequences, and an arithmetic logic unit (ALU) that computes." />

Because instructions are data, programs can produce programs: a compiler writes machine code into
a file, a loader copies it into memory, a JIT compiler writes it into memory and jumps to it. The
same fact is what makes a buffer-overflow exploit possible: if an attacker's bytes land where the
PC will point, the CPU runs them, which is why modern systems mark data pages non-executable.

### A toy stored-program machine

The trace below runs a four-instruction program on an imaginary machine with one register, the
accumulator `ACC`. It is a teaching model, not a real ISA, but the loop is the real one. Cells 0 to
3 hold instructions, cells 4 and 5 hold data, and nothing in memory says which is which: only the PC
decides.

<Trace title="Fetch, decode, execute on a toy machine" accent="blue" speed={1600} frames={[
  { cells: ["LD 4", "AD 5", "ST 5", "HLT", "20", "22"], marks: { 0: "PC" }, vars: { PC: 0, ACC: 0 }, note: "Memory holds the program in cells 0-3 and the data in cells 4 and 5. The PC starts at 0." },
  { active: [0], marks: { 0: "PC" }, vars: { PC: 0, ACC: 0 }, note: "Fetch cell 0 and decode it: LD 4 (load) means copy memory cell 4 into ACC." },
  { active: [4], marks: { 4: "read" }, vars: { PC: 1, ACC: 20 }, note: "Execute: ACC = mem[4] = 20. The PC moves to the next instruction, 1." },
  { active: [1], marks: { 1: "PC" }, vars: { PC: 1, ACC: 20 }, note: "Fetch and decode cell 1: AD 5 (add) means ACC = ACC + mem[5]." },
  { active: [5], marks: { 5: "read" }, vars: { PC: 2, ACC: 42 }, note: "Execute: ACC = 20 + 22 = 42. PC = 2." },
  { active: [2], marks: { 2: "PC" }, vars: { PC: 2, ACC: 42 }, note: "Fetch and decode cell 2: ST 5 (store) means mem[5] = ACC, overwriting the 22." },
  { cells: ["LD 4", "AD 5", "ST 5", "HLT", "20", "42"], active: [5], marks: { 5: "write" }, vars: { PC: 3, ACC: 42 }, note: "Execute: cell 5 now holds 42. PC = 3." },
  { active: [3], marks: { 3: "PC" }, done: [5], vars: { PC: 3, ACC: 42 }, note: "Fetch HLT (halt) and stop. If the PC had pointed at cell 4, the machine would have tried to decode the number 20 as an instruction." },
]} />

Real CPUs run this same loop with many instructions in flight at once; the
[fetch-decode-execute cycle](./cpu-architecture/fetch-decode-execute-cycle.md) page owns the real
version and [pipelining](./cpu-architecture/pipelining.md) shows how the stages overlap.

### The cost: one path to memory

Every instruction and every operand crosses the same path between processor and memory. Processors
got faster much more quickly than memory did, so that path, the **von Neumann bottleneck** (the
name comes from John Backus's 1977 Turing Award lecture), is the reason caches exist. The
[memory hierarchy](./memory-hierarchy/the-memory-hierarchy.md) is the long answer.

A **Harvard architecture** gives instructions and data separate memories and buses, so both can be
read in the same cycle. Many microcontrollers are built this way, and mainstream CPUs borrow the
idea internally with separate level-1 instruction and data caches, while still presenting one
address space to software.

## Pitfalls

- **Abstractions leak through timing.** Two programs with identical results at the ISA layer can
  differ in speed by an order of magnitude because of the microarchitecture: walking an array in
  order hits the cache, walking it with a large stride misses it. The ISA says nothing about time,
  so a correct program can still be slow for reasons only a lower layer explains.
- **Debugging at the wrong layer.** A crash in your code may be a stack overflow (OS and ABI layer),
  a wrong result may be integer overflow (the representation layer, next folder), a slow query may
  be a missing index. Ask first which layer's promise was broken.
- **"The CPU runs my code."** It runs machine code. Everything above it, including the language's
  rules about overflow, evaluation order, and undefined behavior, was settled by the compiler before
  the CPU saw a single byte.
- **Assuming the ISA describes the hardware.** x86-64 has 16 general-purpose registers in the ISA;
  a modern x86 core has many more physical registers and renames between them. The ISA is a
  contract, not a blueprint.

## Check yourself

<Arrange title="Order the layers, top to bottom" items={["Source code", "Instruction set architecture", "Machine code", "Microarchitecture", "Digital logic", "Physical devices"]} />

<Arrange title="Match each tool or event to the layer boundary it works at" slots={["Compiler", "Assembler", "Chip designer", "Page fault handler"]} items={["Source code to ISA instructions", "Instructions to bytes", "ISA to microarchitecture", "OS code entered on a hardware event"]} accent="violet" />

<Recall
  invariant="Each layer keeps its promise to the layer above and hides how. Instructions and data share one memory; only the PC decides which bytes are code."
  costs={[["Contract between software and hardware", "the ISA"], ["What the ISA does not promise", "timing"], ["Price of one shared memory path", "the von Neumann bottleneck, answered by caches"]]}
  reachFor="Locating a bug or a slowdown: name the layer whose promise failed before you read code."
  trap="Treating the ISA as a description of the chip: same instructions, very different speed on different cores." />

## References

- John von Neumann, [*First Draft of a Report on the EDVAC*](https://web.mit.edu/sts.035/www/PDFs/edvac.pdf) (1945) — the stored-program design.
- John Backus, ["Can Programming Be Liberated from the von Neumann Style?"](https://doi.org/10.1145/359576.359579), Communications of the ACM 21(8), 1978 — origin of the term "von Neumann bottleneck".
- David A. Patterson and John L. Hennessy, *Computer Organization and Design* — the layer model and the ISA as contract.
- Randal E. Bryant and David R. O'Hallaron, *Computer Systems: A Programmer's Perspective*, 3rd ed., chapter 1.
- [nand2tetris.org](https://www.nand2tetris.org/) — builds every layer of this stack, from NAND gates to an OS, in twelve projects.

## Related Pages

- [Data Representation](./data-representation/) — what the bits in memory mean: integers, floats, text. Start here next.
- [Instruction Set Architecture](./cpu-architecture/instruction-set-architecture.md) — the contract layer in detail.
- [Registers and Instructions](./assembly/registers-and-instructions.md) — reading the assembly layer.
