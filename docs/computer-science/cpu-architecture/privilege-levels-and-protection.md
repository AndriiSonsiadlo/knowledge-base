---
id: privilege-levels-and-protection
title: Privilege Levels and Protection
sidebar_label: Privilege Levels
sidebar_position: 7
tags: [computer-science, cpu-architecture, protection, rings, kernel]
---

# Privilege Levels and Protection

An operating system runs code it does not trust (a downloaded binary, a browser tab) on the same
CPU as code that owns the machine. Software alone cannot enforce that boundary: if untrusted code may
execute any instruction, it can execute the one that turns the checks off. The boundary has to be a
piece of CPU state the untrusted code cannot change, checked by hardware on every instruction and
every memory access. That state is the **privilege level**, and this page covers what it gates, how
code crosses it, and how x86-64 and AArch64 name it.

**Prerequisites:** [Instruction Set Architecture](./instruction-set-architecture.md),
[Virtual Memory and Paging](../memory-hierarchy/virtual-memory-and-paging.md) (page tables).

## The mode bit and the page bit

On x86-64 the privilege state is the **CPL** (current privilege level), held in the low two bits of
the `CS` register. x86 defines four levels, rings 0 (most privileged) to 3; Linux, Windows and macOS
use ring 0 for the kernel and ring 3 for everything else. Two independent checks use it:

1. **Instruction check.** Privileged instructions run only at CPL 0. Anywhere else they raise a
   general-protection fault (`#GP`) before taking effect.
2. **Memory check.** Every page-table entry has a **U/S** (user/supervisor) bit. At CPL 3, accessing
   a supervisor page raises a page fault. Paging treats CPL 0, 1 and 2 all as supervisor (SDM Vol. 3A,
   paging access rights), so there is no page-level protection between rings 0 to 2: one reason
   rings 1 and 2 go unused.

Both are needed. Without the instruction check, user code could load its own page table (`mov cr3`)
and erase the memory check. Without the memory check, user code could simply write kernel data.

<Simulator title="Does the CPU allow it?" accent="violet" caption="Checks from Intel SDM Vol. 3A: chapter 5 (protection, privileged instructions) and chapter 4 (paging access rights). Simplified: ignores SMAP/SMEP, which add further supervisor-mode checks." params={[
  { id: "cpl", label: "Current privilege level", value: 3, options: [{ value: 3, label: "Ring 3 (user)" }, { value: 0, label: "Ring 0 (kernel)" }] },
  { id: "op", label: "Operation", value: "cr3", options: [
    { value: "add", label: "add rax, rbx" },
    { value: "cr3", label: "mov cr3, rax (switch page tables)" },
    { value: "hlt", label: "hlt (stop the CPU)" },
    { value: "wrmsr", label: "wrmsr (configure the CPU)" },
    { value: "readu", label: "Read a user page (U/S = 1)" },
    { value: "reads", label: "Read a kernel page (U/S = 0)" },
  ] },
]}>
  {({ cpl, op }) => {
    const priv = { cr3: 1, hlt: 1, wrmsr: 1 }[op];
    let ok = true, why = "Ordinary instruction: allowed at any level.";
    if (priv) { ok = cpl === 0; why = ok ? "Privileged instruction at CPL 0: allowed." : "Privileged instruction at CPL 3: #GP fault, vector 13. The kernel decides what happens (Linux sends SIGSEGV)."; }
    if (op === "readu") why = "User page: readable at any level (subject to SMAP when CPL is 0).";
    if (op === "reads") { ok = cpl === 0; why = ok ? "Supervisor page at CPL 0: allowed." : "Supervisor page at CPL 3: page fault (#PF, vector 14) with the U bit set in the error code."; }
    return (
      <div>
        <SimBars items={[{ label: "Allowed", value: ok ? 1 : 0, max: 1, highlight: !ok, format: (v) => (v ? "yes" : "no: fault") }]} />
        <p style={{ margin: "0.75rem 0 0" }}>{why}</p>
      </div>
    );
  }}
</Simulator>

Privileged x86-64 instructions include:

| Instruction | What it controls |
|---|---|
| `mov` to `CR0`, `CR3`, `CR4` | Paging on/off, the page-table root, feature enables |
| `lgdt`, `lidt` | Descriptor tables, including where every exception and interrupt lands |
| `wrmsr`, `rdmsr` | Model-specific registers, including the `syscall` entry point |
| `hlt` | Stop the core until the next interrupt |
| `invlpg` | Drop a TLB entry |

## Crossing the boundary

No instruction lets ring 3 simply set CPL to 0. On 64-bit Linux, execution enters ring 0 in three
ways, and in each the *kernel* chose the destination in advance. (x86 also defines call gates and
`sysenter`; 64-bit Linux does not use call gates, and `sysenter` is only a 32-bit compatibility
entry. Both also land at kernel-chosen addresses.)

<Diagram title="Ways in and out of the kernel" accent="violet" caption="User code can cause a crossing but never choose where it lands: the IDT and the IA32_LSTAR MSR are writable only at CPL 0.">
  <DiagramNode icon="user" title="Ring 3: user code" />
  <DiagramRow>
    <DiagramNode icon="zap" title="Interrupt">Device or timer. Lands at an IDT entry.</DiagramNode>
    <DiagramNode icon="circle-alert" title="Exception">Fault or trap. Lands at an IDT entry.</DiagramNode>
    <DiagramNode icon="send" title="syscall">Deliberate request. Lands at the address in IA32_LSTAR.</DiagramNode>
  </DiagramRow>
  <DiagramArrow label="CPL becomes 0" />
  <DiagramNode icon="shield" title="Ring 0: kernel" accent>Returns with iretq or sysretq, restoring CPL 3.</DiagramNode>
</Diagram>

Exceptions and interrupts are covered on
[Exceptions, Traps, and Interrupts](./exceptions-traps-and-interrupts.md).

## Worked example: one system call

`write(1, buf, 5)` on x86-64 Linux:

<Walkthrough title="From ring 3 to ring 0 and back" accent="violet">
  <Step title="Set up registers">

User code puts the system call number in `rax` (1 for `write` on x86-64 Linux) and arguments in
`rdi`, `rsi`, `rdx`. Still <StepChange>CPL 3</StepChange>.

  </Step>
  <Step title="syscall">

The CPU saves RIP in `rcx` and RFLAGS in `r11`, loads RIP from `IA32_LSTAR` and CS from `IA32_STAR`,
masks RFLAGS with `IA32_FMASK`. Now <StepChange>CPL 0</StepChange>, at an address the kernel chose.
(Intel SDM Vol. 2, `SYSCALL`.)

  </Step>
  <Step title="Kernel works">

The kernel entry code switches to the kernel stack, saves registers, and runs `write`. Reading `buf`
is allowed: user pages are accessible at CPL 0 (Linux opens a window for this when SMAP is enabled).

  </Step>
  <Step title="sysretq">

Restores RIP from `rcx` and RFLAGS from `r11`, and sets <StepChange>CPL 3</StepChange>. The return
value is in `rax`.

  </Step>
</Walkthrough>

The Linux side of this path is in [The Kernel-Userspace Boundary](../../linux/00-overview/the-kernel-userspace-boundary.md).

## Below ring 0, and Arm's numbering

- **VMX root mode** (Intel VT-x, AMD-V) runs a hypervisor beneath a guest's ring 0; see
  [VT-x and AMD-V](./hardware-virtualization/vt-x-and-amd-v.md).
- **System Management Mode (SMM)**, entered by a system management interrupt, runs firmware code from
  memory the OS cannot see.
- **AArch64** uses **exception levels** with the opposite numbering: EL0 user, EL1 kernel, EL2
  hypervisor, EL3 secure monitor. Higher is more privileged. Page-table entries carry separate
  permissions for EL0 and for privileged access, the counterpart of x86's U/S bit.

## Misconceptions

- **"The kernel is a process that user programs talk to."** The kernel is code that runs on the same
  core after a crossing into ring 0, usually on behalf of the process that made the call.
- **"Root runs in ring 0."** The root user is an OS concept; root's processes run in ring 3 like any
  other and still need system calls.
- **"A `#GP` crashes the machine."** It is a fault the kernel handles; usually only the offending
  process dies.

## Recall

<Arrange title="Order a system call on x86-64" items={["Put the call number in rax and arguments in registers", "syscall saves RIP in rcx and jumps to IA32_LSTAR at CPL 0", "Kernel saves registers and runs the handler", "sysretq restores RIP from rcx at CPL 3"]} />

<Recall
  invariant="Privilege is CPU state user code cannot set. It gates instructions (CPL) and memory (U/S bit); every way into ring 0 lands where the kernel decided."
  costs={[["Privileged instruction at CPL 3", "#GP fault"], ["Supervisor page at CPL 3", "page fault"], ["Ways into ring 0", "interrupt, exception, syscall"]]}
  reachFor="Explaining why a process cannot just disable the kernel's checks, or what a system call actually does to the CPU."
  trap="Thinking privilege is only about instructions. Without the page-table U/S bit, user code could read kernel memory with an ordinary mov." />

## References

- Intel SDM Vol. 3A, chapter 5 "Protection" (CPL, privileged instructions) and chapter 4 "Paging" (U/S access rights, SMAP/SMEP).
- Intel SDM Vol. 2: `SYSCALL`, `SYSRET` (MSRs used, registers saved).
- Arm, [Arm Architecture Reference Manual for A-profile](https://developer.arm.com/documentation/ddi0487/latest): exception levels and stage 1 access permissions.
- Linux `arch/x86/entry/syscalls/syscall_64.tbl`: `write` is number 1.

## Related Pages

- [Exceptions, Traps, and Interrupts](./exceptions-traps-and-interrupts.md): the mechanism behind two of the three crossings.
- [Speculative Execution and Spectre](./superscalar-and-out-of-order/speculative-execution-and-spectre.md): Meltdown, which leaked across this boundary through speculation.
