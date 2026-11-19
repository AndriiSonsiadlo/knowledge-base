---
id: exceptions-traps-and-interrupts
title: "Exceptions, Traps, and Interrupts"
sidebar_label: "Exceptions and Interrupts"
sidebar_position: 8
tags: [computer-science, cpu-architecture, interrupts, exceptions]
---

# Exceptions, Traps, and Interrupts

A CPU running a program needs a way to stop and run something else. There are only two reasons:
the current instruction cannot complete (it touched an unmapped page, divided by zero, asked for the
kernel), or something outside the CPU wants attention (a timer fired, a packet arrived). Both use the
same hardware mechanism: look up a handler in a table the kernel controls, save just enough state to
come back, and jump. This page explains that mechanism, the vocabulary for its variants (fault,
trap, abort, interrupt), and why the difference between a fault and a trap is what makes demand
paging possible.

**Prerequisites:** [The Fetch-Decode-Execute Cycle](./fetch-decode-execute-cycle.md),
[Privilege Levels and Protection](./privilege-levels-and-protection.md),
[Out-of-Order Execution](./superscalar-and-out-of-order/out-of-order-execution.md) (for precise exceptions).

## The taxonomy

The first split is whether the event is caused by the instruction stream (**synchronous**, an
**exception**) or arrives from outside regardless of what is executing (**asynchronous**, an
**interrupt**). Intel SDM Vol. 3A chapter 6 then splits exceptions by *when* they are reported:

| Kind | Cause | Saved RIP points at | Example (x86-64 vector) |
|---|---|---|---|
| **Fault** | Instruction cannot complete; detected before it takes effect | The faulting instruction: it re-runs after the handler | Page fault `#PF` (14), general protection `#GP` (13) |
| **Trap** | Instruction completed and requested or caused the event | The next instruction | Breakpoint `#BP` (3), from `int3` |
| **Abort** | Severe error; state may not be restartable | Not reliable | Double fault `#DF` (8), machine check `#MC` (18) |
| **Interrupt** | External device, via the interrupt controller | The next instruction not yet executed | Timer, disk, NIC (vectors 32 to 255) |
| **NMI** | External, cannot be masked by IF | The next instruction | Vector 2: watchdogs, hardware error reports |

Pick an event and see what the CPU does with it:

<Simulator title="What happens on each event (x86-64)" accent="amber" caption="Vector numbers, error codes and fault/trap classes from Intel SDM Vol. 3A, chapter 6 (exception and interrupt reference). The 64-bit mode frame always includes SS and RSP." params={[
  { id: "e", label: "Event", value: "pf", options: [
    { value: "pf", label: "Load from a page not in memory" },
    { value: "gp", label: "User code executes hlt" },
    { value: "de", label: "Integer divide by zero" },
    { value: "bp", label: "int3 (debugger breakpoint)" },
    { value: "irq", label: "Timer interrupt" },
    { value: "irqmasked", label: "Timer interrupt while IF = 0" },
  ] },
]}>
  {({ e }) => {
    const E = {
      pf: ["Fault", "14 (#PF)", "yes: present, write and user bits; the faulting address goes in CR2", "the faulting load", "Kernel maps the page; the load re-executes and succeeds."],
      gp: ["Fault", "13 (#GP)", "yes (0 here)", "the hlt", "Privileged instruction at CPL 3. Kernel typically kills the process (SIGSEGV on Linux)."],
      de: ["Fault", "0 (#DE)", "no", "the div", "Kernel delivers SIGFPE on Linux; re-running would fault again."],
      bp: ["Trap", "3 (#BP)", "no", "the instruction after int3", "Debugger takes over; it rewinds RIP by one byte to restore the original instruction."],
      irq: ["Interrupt", "32 to 255 (chosen by the OS)", "no", "the next instruction to run", "Handler acknowledges the controller, runs, returns. The program never notices."],
      irqmasked: ["Interrupt (pending)", "not delivered yet", "-", "-", "IF = 0 delays the interrupt; the controller holds it until IF is set again. Delayed, not lost."],
    }[e];
    const rows = [["Class", E[0]], ["Vector", E[1]], ["Error code pushed", E[2]], ["Saved RIP points at", E[3]], ["Afterwards", E[4]]];
    return (
      <div style={{ overflowX: "auto" }}><table style={{ fontSize: "0.9rem", display: "table", width: "100%" }}>
        <tbody>{rows.map(([k, v]) => <tr key={k}><th style={{ textAlign: "left", width: "35%" }}>{k}</th><td style={{ overflowWrap: "anywhere" }}>{v}</td></tr>)}</tbody>
      </table></div>
    );
  }}
</Simulator>

## Precise exceptions

An [out-of-order core](./superscalar-and-out-of-order/out-of-order-execution.md) has many
instructions in flight. When one faults, the CPU reports the fault only when that instruction reaches
the head of the reorder buffer, then discards everything younger. The handler therefore sees a
**precise** state: every earlier instruction completed, the faulting one and everything after it did
not. This guarantee is what lets a handler fix the cause and simply re-run the instruction, which
is the whole of demand paging: a load from a non-resident page faults, the kernel brings the page in,
`iretq` re-executes the load, and the program never knows.

## Vectoring: how the handler is found

Every event has a small integer, its **vector**. On x86-64 the vector indexes the **Interrupt
Descriptor Table (IDT)**, up to 256 gate descriptors, whose address is in the `IDTR` register loaded
by the privileged `lidt` instruction. Vectors 0 to 31 are reserved for CPU exceptions; 32 to 255 are
free for interrupts.

<Diagram flow title="Delivering a page fault from user mode" accent="amber" caption="User code decides that an event happens, never where control lands: the destination comes from a table only the kernel can write.">
  <DiagramNode icon="user" title="User code: mov rax, [rbx]">Page not present: fault detected at retirement.</DiagramNode>
  <DiagramArrow label="vector 14" />
  <DiagramNode icon="library" title="IDT entry 14" accent>Handler address, target code segment, gate type.</DiagramNode>
  <DiagramArrow label="CPL 3 to 0: load kernel stack pointer from the TSS" />
  <DiagramNode icon="layers" title="Push frame on kernel stack">SS, RSP, RFLAGS, CS, RIP, then the error code.</DiagramNode>
  <DiagramArrow label="jump" />
  <DiagramNode icon="shield" title="Kernel handler">Saves remaining registers itself, fixes the page, iretq.</DiagramNode>
</Diagram>

The hardware saves only that small frame. General-purpose and vector registers are saved by the
kernel's entry code. `iretq` pops the frame and resumes at the saved RIP: the faulting instruction
for a fault, the next one for a trap or interrupt.

System calls on x86-64 normally use the `syscall` instruction, which jumps to an address in an MSR
rather than going through the IDT; the [privilege page](./privilege-levels-and-protection.md) covers it.

## Masking interrupts

`RFLAGS.IF` gates maskable external interrupts: `cli` clears it, `sti` sets it. While IF is 0, the
interrupt controller holds pending interrupts and delivers them once IF is set again. Kernels use
this for short sections that must not be interrupted on this core. Exceptions are not affected by IF
(a fault cannot be postponed: the instruction cannot proceed), and NMIs ignore it by design.

## Worked example: a demand-paged load

<Walkthrough title="One page fault, start to finish" accent="amber">
  <Step title="The load faults">

`mov rax, [rbx]` with `rbx` pointing into a page the kernel has not loaded yet. The page-table entry
has its present bit clear. The CPU writes the address to <StepChange>CR2</StepChange> and raises vector 14.

  </Step>
  <Step title="Hardware entry">

CPL 3 to 0: switch to the kernel stack, push SS, RSP, RFLAGS, CS, RIP (the address of the `mov`),
and an error code with <StepChange>P = 0, W = 0, U = 1</StepChange>: not present, read, from user mode.

  </Step>
  <Step title="Kernel handler">

Reads CR2 and the error code, finds the address belongs to the process's mapped file, reads the page
in, and sets the PTE <StepChange>present</StepChange>.

  </Step>
  <Step title="Return">

`iretq` restores RIP to the `mov`. It executes again, the translation now succeeds, and `rax` gets
the value. The program saw nothing but a slow load.

  </Step>
</Walkthrough>

The Linux code for this path is traced in [The Life of a Page Fault](../../linux/02-guided-traces/the-life-of-a-page-fault.md).

## Arm64: fewer vectors, a syndrome register

AArch64 does not have one vector per cause. The table at `VBAR_ELn` has 16 entries, indexed by type
(synchronous, IRQ, FIQ, SError) and by where the exception came from (current level using SP_EL0, current level using SP_ELx,
lower level in AArch64, lower level in AArch32). A synchronous handler reads **`ESR_ELn`** (Exception Syndrome Register) to learn the cause:
data abort, undefined instruction, `SVC` system call. External interrupts arrive as IRQ or FIQ and
the handler asks the **GIC** (Generic Interrupt Controller) which device it was.

## Misconceptions

- **"Traps and faults are the same."** The difference is the saved RIP. A fault re-runs the
  instruction; a trap continues after it.
- **"Masking interrupts drops them."** They are delayed until IF is set again.
- **"A page fault is an error."** Most are routine: demand paging, copy-on-write, stack growth.

## Recall

<Arrange title="Match each event to its class" slots={["Page not present", "int3", "Double fault", "Network card receives a packet"]} items={["Fault: re-run the instruction", "Trap: continue after it", "Abort: not restartable", "Interrupt: asynchronous"]} />

<Recall
  invariant="Every event is a vector into a kernel-owned table; the hardware saves a small frame and the saved RIP decides whether the instruction re-runs (fault) or not (trap, interrupt)."
  costs={[["x86-64 IDT", "256 vectors; 0 to 31 CPU exceptions"], ["Hardware-saved state", "SS, RSP, RFLAGS, CS, RIP (+ error code)"], ["Masked interrupt", "delayed, not lost"]]}
  reachFor="Explaining how demand paging, debuggers, and preemptive scheduling get control from a running program."
  trap="Assuming the CPU saves all registers on an exception. It saves five; the kernel's entry code saves the rest." />

## References

- Intel SDM Vol. 3A, chapter 6 "Interrupt and Exception Handling": IDT, vector table with classes and error codes, 64-bit stack frame, IF and NMI.
- Arm, [Arm Architecture Reference Manual for A-profile](https://developer.arm.com/documentation/ddi0487/latest): exception model, `VBAR_ELn`, `ESR_ELn`.
- OSDev Wiki, [Exceptions](https://wiki.osdev.org/Exceptions): per-vector quick reference.

## Related Pages

- [Hardware the Kernel Assumes](../../linux/00-overview/hardware-the-kernel-assumes.md): the Linux view of these mechanisms.
- [Interrupt Controllers](../buses-and-io/interrupt-controllers.md): how a device's signal becomes a vector.
