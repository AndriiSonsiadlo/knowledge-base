---
id: instruction-set-architecture
title: Instruction Set Architecture (ISA)
sidebar_label: Instruction Set Architecture
sidebar_position: 2
tags: [computer-science, cpu, isa, risc, cisc, x86, arm, risc-v]
---

# Instruction Set Architecture (ISA)

A compiled program is a stream of bytes. For those bytes to mean the same thing on a laptop from
2015 and a server from 2025, something must fix what each byte pattern does, which registers exist,
and how memory is addressed. That fixed contract is the **instruction set architecture (ISA)**.
Everything else about a processor (how many pipeline stages it has, how big its caches are, how it
predicts branches) is the **microarchitecture**, and can change freely between chip generations as
long as the contract holds.

This page explains what the contract contains, how the three ISAs you will meet today (x86-64,
AArch64, RISC-V) differ in shape, and how one line of C turns into each of them.

**Prerequisites:** [How Computers Work](../how-computers-work.md) (what a CPU, memory and a
program are).

## The contract and what sits below it

<Diagram title="One contract, many implementations" accent="blue" caption="Software only sees the ISA. Two chips with the same ISA run the same binary, however different their insides are.">
  <DiagramNode icon="file-text" title="Compiled program">Machine code: a sequence of encoded instructions.</DiagramNode>
  <DiagramArrow label="relies only on" />
  <DiagramNode variant="pill" accent>ISA: instructions, encodings, registers, memory model, privilege rules</DiagramNode>
  <DiagramArrow label="implemented by" />
  <DiagramGroup label="Microarchitectures (invisible to the program)">
    <DiagramNode icon="cpu" title="Chip A">Short pipeline, small caches, in-order.</DiagramNode>
    <DiagramNode icon="cpu" title="Chip B">Deep pipeline, out-of-order, large caches.</DiagramNode>
  </DiagramGroup>
</Diagram>

An ISA specification defines:

| Part | What it fixes | Example |
|---|---|---|
| **Instructions** | The operations that exist and their exact effect on state | `ADD` adds two operands and writes the result and flags |
| **Encoding** | Which bit pattern means which instruction | x86-64 `48 01 D8` is `add rax, rbx` |
| **Architectural registers** | The named storage the program can use | x86-64: 16 general-purpose 64-bit registers |
| **Addressing modes** | How an instruction names a memory operand | `[base + index*scale + displacement]` on x86-64 |
| **Memory model** | Which reorderings of loads and stores other cores may observe | x86 TSO vs Arm's weaker model, see [memory ordering](./memory-ordering/why-reordering-happens.md) |
| **Privilege and exceptions** | Which instructions are restricted, and what happens on faults | [Privilege levels](./privilege-levels-and-protection.md), [exceptions](./exceptions-traps-and-interrupts.md) |

An **opcode** is the field of an encoding that selects the operation; **operands** are what it acts
on (a register, an immediate constant, or a memory location). **Assembly language** is a
human-readable spelling of the same instructions, one line per instruction; the
[Assembly](/knowledge-base/docs/computer-science/assembly) section teaches reading it.

## Two design philosophies

Early ISAs (x86 began in 1978) were designed when memory was expensive and compilers were weak, so
single instructions did a lot: read memory, compute, and write memory in one go. This style is
called **CISC** (complex instruction set computer). In the 1980s, RISC (reduced instruction set
computer) designs bet the other way: few, uniform instructions that are easy to decode and pipeline,
with only explicit loads and stores touching memory (a **load/store architecture**).

| Aspect | x86-64 (CISC) | AArch64 (RISC) | RISC-V (RISC) |
|---|---|---|---|
| Instruction length | Variable, 1 to 15 bytes | Fixed 32 bits | 32 bits; optional 16-bit compressed forms (C extension) |
| General-purpose registers | 16 (`rax`..`r15`) | 31 (`x0`..`x30`) plus a zero/stack register | 32 (`x0`..`x31`, `x0` always reads 0) |
| Arithmetic on memory operands | Yes (`add eax, [rdi]`) | No: load, operate, store | No: load, operate, store |
| Licensing | Intel and AMD | Licensed by Arm | Open standard, royalty-free |

Sources for the table: Intel SDM Vol. 1 section 3.4 (registers) and Vol. 2 chapter 2
(instruction format and the 15-byte limit); Arm Architecture Reference Manual for A-profile, chapter on the A64 instruction
set; RISC-V Unprivileged ISA specification, chapters on RV64I and the C extension.

:::info[The labels describe the encoding, not the engine]
Modern x86-64 cores decode each instruction into one or more simpler internal operations
(**micro-ops**) and execute those on a RISC-like core. Intel's optimization manual describes this
front end for each microarchitecture. So "CISC vs RISC" today mostly tells you how hard the decoder's
job is, not how the execution units work.
:::

## Decoding an instruction, byte by byte

Take `add rax, rbx` (x86-64: `rax = rax + rbx`). The assembler emits three bytes:

```text
48 01 d8
```

<Walkthrough title="Decoding 48 01 D8" accent="blue" caption="Field layout from Intel SDM Vol. 2, chapter 2 (instruction format) and the ADD entry in chapter 3.">
  <Step title="Prefix: 48">

`0x48` is a **REX prefix** (`0100 W R X B` with `W=1`). `W=1` says "the operands are 64 bits wide".
Without it, the same opcode would be a 32-bit `add eax, ebx`.

  </Step>
  <Step title="Opcode: 01">

`0x01` is `ADD r/m64, r64`: add a register into a register-or-memory operand. The decoder now knows
an operand-description byte follows.

  </Step>
  <Step title="ModRM: D8">

`0xD8` = `11 011 000` in binary. `mod=11` means the r/m operand is a register, not memory.
`reg=011` is <StepChange>`rbx`</StepChange> (the source), `r/m=000` is <StepChange>`rax`</StepChange>
(the destination).

  </Step>
  <Step title="Length known only now">

The decoder could not know this instruction was 3 bytes until it had read the prefix, the opcode, and
the ModRM byte. Only then can it find where the next instruction starts. A fixed-length ISA knows
every boundary in advance: instruction `k` starts at byte `4k`.

  </Step>
</Walkthrough>

That last step is the practical cost of variable length: decoding several x86 instructions per cycle
requires finding boundaries in parallel, which needs extra hardware. AArch64's fixed 32-bit width
makes this trivial.

## One line of C, two ISAs

The same function compiled with `-O2` (GCC on x86-64, Clang targeting AArch64):

```c title="c.c"
int f(int *p, int b) { return *p += b; }
```

<Tabs groupId="isa">
<TabItem value="x86" label="x86-64">

```text
f:
    movl  (%rdi), %eax      # load *p
    addl  %esi, %eax        # add b
    movl  %eax, (%rdi)      # store back to *p
    ret
```

</TabItem>
<TabItem value="arm" label="AArch64">

```text
f:
    ldr  w9, [x0]           // load *p
    mov  x8, x0
    add  w0, w9, w1         // add b
    str  w0, [x8]           // store back to *p
    ret
```

</TabItem>
</Tabs>

(GCC's `endbr64`, a control-flow-integrity marker, is omitted from the x86 listing.)

Both compilers chose load, add, store here, because the result is also the return value. x86 could
have written `addl %esi, (%rdi)` in one instruction; AArch64 has no such form. The arguments arrive
in different registers too (`rdi`/`esi` vs `x0`/`w1`). Which register carries which argument is not
the ISA but the **calling convention**, an agreement layered on top of it (see
[calling conventions](../assembly/calling-conventions/system-v-amd64-abi.md)).

## Pitfalls

- **"Same ISA" does not mean "same instructions available".** x86-64 has optional extensions (AVX2,
  AVX-512, AES-NI). Running an AVX-512 instruction on a CPU without it raises an invalid-opcode
  exception. Programs detect features at run time with `CPUID` (x86) or the ID registers / OS
  hwcaps (Arm) before using them.
- **Microarchitecture leaks into performance, not correctness.** The ISA promises results, never
  timing. Two chips with the same ISA can differ several-fold in speed on the same binary.
- **Byte order is an ISA property.** x86-64 is little-endian; AArch64 and RISC-V are little-endian in
  normal use. Raw memory dumps and binary file formats must state their byte order.
- **Calling conventions are not the ISA.** Linux and Windows use different x86-64 conventions on the
  same hardware.

## Recall

<Arrange title="Match each property to its ISA" slots={["x86-64", "AArch64", "RISC-V"]} items={["Variable length, 1 to 15 bytes", "Fixed 32-bit, 31 general registers", "Open standard, x0 hardwired to zero"]} />

<Recall
  invariant="The ISA is the contract (instructions, encodings, registers, memory model, privilege). The microarchitecture is everything below it and is free to change."
  costs={[["Variable-length decode", "boundaries found serially or with extra hardware"], ["Fixed-length decode", "boundaries known: instruction k at byte 4k"], ["Load/store ISA", "more instructions, each simpler"]]}
  reachFor="Explaining why a binary runs on one CPU but not another, or why x86 and Arm compile the same C differently."
  trap="Assuming every x86-64 CPU has every extension: AVX-512 on a CPU without it is an invalid-opcode fault. Check CPUID first." />

## References

- Intel, [64 and IA-32 Architectures Software Developer's Manuals](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html): Vol. 1 section 3.4 (registers), Vol. 2 chapter 2 (instruction format, REX, ModRM, 15-byte limit).
- Arm, [Arm Architecture Reference Manual for A-profile architecture](https://developer.arm.com/documentation/ddi0487/latest): A64 instruction set and register file.
- RISC-V International, [RISC-V ISA Specifications](https://riscv.org/technical/specifications/): Unprivileged ISA (RV64I, C extension).
- Encodings and listings on this page were produced with GNU `as`/`objdump`, GCC `-O2` (x86-64) and Clang `-O2 --target=aarch64-linux-gnu`.

## Related Pages

- [The Fetch-Decode-Execute Cycle](./fetch-decode-execute-cycle.md): what the CPU does with each instruction once it has the bytes.
- [Registers and Instructions](../assembly/registers-and-instructions.md): the x86-64 register set and common instructions in practice.
