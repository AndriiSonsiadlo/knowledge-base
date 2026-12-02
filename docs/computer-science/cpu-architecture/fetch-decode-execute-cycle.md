---
id: fetch-decode-execute-cycle
title: The Fetch-Decode-Execute Cycle
sidebar_label: Fetch-Decode-Execute Cycle
sidebar_position: 3
tags: [computer-science, cpu, instruction-cycle]
---

# The Fetch-Decode-Execute Cycle

A program in memory is inert bytes. Something has to read those bytes one instruction at a time,
work out what each one asks for, do it, and move on to the next. That loop is the
**fetch-decode-execute cycle**, and it is the whole of what "running a program" means at the
hardware level. Every later page in this section (pipelining, out-of-order execution, speculation)
is a way of running this same loop faster without changing its visible result.

**Prerequisites:** [Instruction Set Architecture](./instruction-set-architecture.md) (what an
instruction and its encoding are).

## The parts involved

Four pieces of hardware take part:

- The **program counter (PC)**, a register holding the address of the next instruction. x86-64 calls
  it `rip`; AArch64 and RISC-V call it `pc`.
- **Memory** (in practice the instruction cache in front of it), which holds the instruction bytes.
- The **control unit**, which decodes an instruction and drives the other parts.
- The **register file** and the **ALU** (arithmetic logic unit), which hold operands and compute.

<Diagram flow title="One trip around the cycle" accent="green" caption="The pulse follows the order of work for one instruction. The last arrow returns to the start: the loop never ends while the CPU runs.">
  <DiagramNode icon="target" title="1. Fetch">Read the bytes at the address in the PC.</DiagramNode>
  <DiagramArrow label="instruction bytes" />
  <DiagramNode icon="binary" title="2. Decode">Find the opcode and operands; read source registers.</DiagramNode>
  <DiagramArrow label="operation + operand values" />
  <DiagramNode icon="cpu" title="3. Execute" accent>ALU computes, or memory is read/written, or a branch target is computed.</DiagramNode>
  <DiagramArrow label="result" />
  <DiagramNode icon="inbox" title="4. Write back and update PC">Store the result; PC becomes the next address (or the branch target).</DiagramNode>
  <DiagramArrow label="next instruction" dashed />
  <DiagramNode variant="pill">Back to fetch</DiagramNode>
</Diagram>

Textbooks split the stages differently (the classic RISC teaching pipeline uses five: fetch, decode,
execute, memory access, write-back). The number matters less than the fact that each stage is
separate hardware doing a separate job.

## The stages, one at a time

1. **Fetch.** The CPU sends the PC to the instruction cache and receives the instruction bytes. On a
   fixed-length ISA it reads exactly 4 bytes; on x86-64 it reads a window of bytes and lets the
   decoder find where the instruction ends.
2. **Decode.** The control unit splits the bits into fields (opcode, register numbers, immediate
   values), reads the source registers, and decides which control signals the execute stage needs.
3. **Execute.** Depending on the instruction: the ALU adds, compares or shifts; or the address of a
   memory operand is computed and memory is read or written; or a branch condition is tested and the
   target address is computed.
4. **Write back and update the PC.** The result goes into the destination register. The PC is set to
   the address right after this instruction, **unless** the instruction was a taken branch, in which
   case it is set to the branch target.

## Worked example: three instructions

The program below adds `rbx` to `rax` and loops back while the result is zero. Treat each row as one full trip
around the cycle (a non-pipelined CPU). Encodings are from GNU `as`; addresses are offsets.

```text
0x0:  48 01 d8        add  rax, rbx     ; rax = rax + rbx
0x3:  48 85 c0        test rax, rax     ; set ZF if rax == 0
0x6:  74 f8           je   0x0          ; if ZF, jump back to 0x0
0x8:  ...
```

<Walkthrough title="The PC through three instructions" accent="green" caption="Start: rax = 0, rbx = 0, so the loop runs again once. Watch the PC.">
  <Step title="Cycle 1: add">

Fetch at PC `0x0`, bytes `48 01 d8`. Decode: ADD, source `rbx`, destination `rax`. Execute: 0 + 0 = 0.
Write back `rax = 0`. PC <StepChange>`0x0 → 0x3`</StepChange> (instruction length 3).

  </Step>
  <Step title="Cycle 2: test">

Fetch at `0x3`. `test` ANDs `rax` with itself and only sets flags: the result is 0, so the zero flag
<StepChange>ZF = 1</StepChange>. No register is written. PC `0x3 → 0x6`.

  </Step>
  <Step title="Cycle 3: je, taken">

Fetch at `0x6`, bytes `74 f8`. `f8` is −8, a displacement relative to the *next* instruction (0x8).
ZF is 1, so the branch is taken: PC <StepChange>`0x6 → 0x0`</StepChange>, not `0x8`.

  </Step>
  <Step title="Cycle 4: add again">

Fetch at `0x0` once more. The loop is just the PC being set backwards. Had `rax` been nonzero, `je`
would have left the PC at `0x8` and execution would fall through.

  </Step>
</Walkthrough>

The third step is the one that causes trouble for fast CPUs. Until the `je` has executed, the next
PC is unknown: `0x0` or `0x8`. A CPU that wants to fetch the next instruction before the current one
finishes has to guess. That is the problem [pipelining](./pipelining.md) runs into and
[branch prediction](./superscalar-and-out-of-order/branch-prediction.md) solves.

## Where interrupts fit

Between finishing one instruction and fetching the next, the CPU checks for pending interrupts (a
timer, a device). If one is pending and enabled, it saves the PC and jumps to a handler instead.
This check is how an operating system regains control from a program that never calls it. The
mechanism is covered in [Exceptions, Traps and Interrupts](./exceptions-traps-and-interrupts.md).

## Misconceptions

- **"One instruction per clock cycle."** The cycle described here is a logical sequence of steps,
  not one clock tick. A simple CPU might spend several clock cycles on one instruction; a modern
  core overlaps dozens of instructions at different stages and can finish more than one per clock.
- **"The CPU executes the source code in order, so it runs in order."** The visible result matches
  in-order execution. Inside, modern cores reorder freely; the
  [out-of-order](./superscalar-and-out-of-order/out-of-order-execution.md) page shows how they keep the illusion.
- **"PC + 1."** The PC advances by the instruction's length in bytes: 4 on AArch64, 1 to 15 on
  x86-64.

## Recall

<Arrange title="Put one trip around the cycle in order" items={["Send PC to instruction cache", "Split bits into opcode and operand fields", "ALU computes or memory is accessed", "Write result to destination register", "Set PC to next address or branch target"]} />

<Recall
  invariant="The PC always names the next instruction. Every instruction ends by updating it: to the following address, or to a branch target."
  costs={[["Straight-line instruction", "PC += instruction length"], ["Taken branch", "PC = target; next fetch unknown until it resolves"], ["Interrupt check", "between instructions"]]}
  reachFor="Explaining what a CPU does at the lowest level, and why branches are the hard case for every speed-up that follows."
  trap="Thinking of the stages as one clock tick each. They are a logical order; real cores overlap and reorder them." />

## References

- Patterson and Hennessy, *Computer Organization and Design*, RISC-V edition, chapter 4 (the processor: datapath and control).
- Intel SDM Vol. 2, entries for `ADD`, `TEST` and `Jcc` (flag effects and rel8 displacement relative to the next instruction).
- [nand2tetris](https://www.nand2tetris.org/), project 5: build a fetch-execute CPU from gates.

## Related Pages

- [Pipelining](./pipelining.md): overlap the stages of consecutive instructions.
- [Registers and Instructions](../assembly/registers-and-instructions.md): the x86-64 instructions used above, in practice.
