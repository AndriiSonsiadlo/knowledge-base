---
id: the-call-stack
title: The Call Stack
sidebar_label: The Call Stack
sidebar_position: 1
tags: [computer-science, assembly, low-level, x86-64, stack]
---

# The Call Stack

A function needs somewhere to keep its local variables, and it needs to know where to go back to
when it finishes. Neither can live at a fixed address: `f` may call `g`, which calls `f` again, and
each active call needs its own copy. Registers are too few to hold all of that. The solution every
mainstream CPU uses is a **stack**: a region of memory used last-in, first-out, with one register
pointing at its top. Calls push onto it and returns pop off it, so the most recent call is always on
top and nesting of any depth works for free.

This page covers the stack itself: the four instructions that change it, the frame a function builds
on it, and how optimisation changes that frame. The rules for which register carries which argument
come next, in [System V AMD64 ABI](./system-v-amd64-abi.md).

**Prerequisites:** [x86-64 Registers and Instructions](../registers-and-instructions.md) (`rsp`,
`rip`, `mov`), and the [stack as a data structure](../../algorithms/data-structures/stacks-and-queues.md).

## The stack grows down

On x86-64 the stack starts at a high address and grows toward **lower** addresses. `rsp` (the stack
pointer) holds the address of the last value pushed. "Top of the stack" therefore means the
*lowest* occupied address, which is the opposite of how a picture of a pile suggests it.

<Diagram title="One thread's stack, drawn with high addresses on top" accent="blue" caption="Each active call owns one frame. The newest frame is at the lowest addresses, and rsp marks its edge.">
  <DiagramNode icon="layers" title="Older frames">main, and whatever called it. Higher addresses.</DiagramNode>
  <DiagramArrow label="called" />
  <DiagramNode icon="layers" title="Caller's frame">Its locals, then the return address its call pushed.</DiagramNode>
  <DiagramArrow label="called" />
  <DiagramNode icon="layers" title="Current frame" accent>Saved registers and locals of the running function. rsp points at its lowest byte.</DiagramNode>
  <DiagramArrow label="push / sub rsp grow it this way" dashed />
  <DiagramNode icon="eye-off" title="Below rsp" dashed>Free memory: anything stored here may be overwritten.</DiagramNode>
</Diagram>

Each thread has its own stack. On Linux the main thread's maximum size comes from the `RLIMIT_STACK`
resource limit (`ulimit -s`, commonly 8192 KiB); running past it is a **stack overflow**, which the
kernel reports as a segmentation fault.

## Four instructions move the stack

Only four instructions change `rsp` implicitly. Each is a fixed pair of simpler steps (Intel SDM
Vol. 2, entries for `PUSH`, `POP`, `CALL`, `RET`):

| Instruction | Does | As two steps |
|---|---|---|
| `push x` | put `x` on top | `rsp = rsp - 8`, then store `x` at `[rsp]` |
| `pop r` | take the top into `r` | load `[rsp]` into `r`, then `rsp = rsp + 8` |
| `call f` | go to `f`, remember where from | `push` the address of the next instruction, then `jmp f` |
| `ret` | go back | `pop` into `rip` |

`call` and `ret` are just `push` and `pop` with `rip` as the register. Nothing marks the value
`call` pushed as special: `ret` jumps to whatever 8 bytes sit at `[rsp]`. That fact is behind both
the elegance of nested calls and the classic stack-smashing attack.

Functions also make room in one move with `sub rsp, N` and release it with `add rsp, N` (or
`leave`, below). Type a sequence below and watch the stack change. Supported: `push` (a number or
register), `pop reg`, `call name`, `ret`, `mov reg, value`, `sub rsp, N`, `add rsp, N`, separated by
`;`. Addresses are illustrative, starting from `rsp = 0x1000`.

<Simulator title="Stack builder" accent="green" params={[
  { id: "prog", label: "Instructions", kind: "text", value: "mov rax, 42; push rax; push 7; pop rbx; pop rcx; call f; ret" },
]}>
  {({ prog }) => {
    const hex = (n) => `0x${n.toString(16)}`;
    const regs = { rax: "?", rbx: "?", rip: "caller" };
    const slots = [];
    let rsp = 0x1000;
    const log = [];
    const lines = prog.split(";").map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 16);
    const val = (x) => (x in regs ? regs[x] : x);
    for (const ln of lines) {
      let m;
      if ((m = ln.match(/^push\s+(\w+)$/))) { rsp -= 8; slots.push({ addr: rsp, v: val(m[1]) }); }
      else if ((m = ln.match(/^pop\s+(\w+)$/))) {
        if (!slots.length) { log.push(`"${ln}": nothing was pushed here, so it would read the caller's data.`); break; }
        regs[m[1]] = slots.pop().v; rsp += 8;
      }
      else if ((m = ln.match(/^call\s+(\w+)$/))) {
        if (rsp % 16 !== 0) log.push(`"${ln}": rsp ends in ${hex(rsp % 16)}, not 0. The System V ABI requires rsp to be 16-byte aligned at a call.`);
        rsp -= 8; slots.push({ addr: rsp, v: "return address" }); regs.rip = m[1];
      }
      else if (ln === "ret") {
        if (!slots.length) { log.push(`"ret": returns to the caller (the stack is back where it started).`); regs.rip = "caller"; continue; }
        const t = slots.pop(); rsp += 8;
        regs.rip = t.v === "return address" ? "after the call" : `${t.v} (not a return address!)`;
        if (t.v !== "return address") log.push(`"ret" popped ${t.v} into rip: the CPU now jumps to address ${t.v}. This is what a stack-smashing bug looks like.`);
      }
      else if ((m = ln.match(/^mov\s+(\w+),\s*(\w+)$/))) regs[m[1]] = val(m[2]);
      else if ((m = ln.match(/^(sub|add)\s+rsp,\s*(\d+)$/))) {
        const n = Number(m[2]);
        if (n % 8) { log.push(`"${ln}": use a multiple of 8 in this builder.`); break; }
        if (m[1] === "sub") for (let k = 0; k < n / 8; k++) { rsp -= 8; slots.push({ addr: rsp, v: "(reserved)" }); }
        else for (let k = 0; k < n / 8 && slots.length; k++) { slots.pop(); rsp += 8; }
      }
      else { log.push(`"${ln}" is not supported here.`); break; }
    }
    return (
      <div>
        <ol className="kb-tr__track kb-tr__track--column" aria-label="Stack, highest address first">
          <li className="kb-tr__cell kb-tr__cell--out"><span className="kb-tr__index">0x1000+</span><span className="kb-tr__value">caller's frame</span><span className="kb-tr__mark">{slots.length ? "" : "rsp"}</span></li>
          {slots.map((s, k) => (
            <li key={s.addr} className={`kb-tr__cell ${k === slots.length - 1 ? "kb-tr__cell--active" : "kb-tr__cell--live"}`}>
              <span className="kb-tr__index">{hex(s.addr)}</span>
              <span className="kb-tr__value">{String(s.v)}</span>
              <span className="kb-tr__mark">{k === slots.length - 1 ? "rsp" : ""}</span>
            </li>
          ))}
        </ol>
        <dl className="kb-tr__vars">
          {[["rsp", hex(rsp)], ["rsp mod 16", rsp % 16], ...Object.entries(regs)].map(([k, v]) => (
            <div key={k} className="kb-tr__var"><dt>{k}</dt><dd>{String(v)}</dd></div>
          ))}
        </dl>
        {log.map((l) => <p key={l} className="kb-sim__note">{l}</p>)}
      </div>
    );
  }}
</Simulator>

The default program is balanced: two pushes, two pops (`pop` takes the newest value first, so
`rbx` gets 7 and `rcx` gets 42), then a call and a return, leaving `rsp` back at `0x1000`. Things to
try, each an edit to the default:

- Replace `ret` with `sub rsp, 32`: the frame stops mid-call, showing the return address with
  32 bytes reserved below it, the space a function takes for its locals.
- Insert `push 1` before `call f`: `rsp` ends in `8` at the call and the alignment rule complains.
- Replace `call f; ret` with `push 7; ret`: `ret` pops 7 into `rip` and jumps to address 7. A
  buffer overflow that overwrites a return address does exactly this.

## The frame a function builds

Unoptimised code (`-O0`) gives every function the same shape, so a debugger can find every local at
a fixed offset from one register. On entry, the **prologue**:

1. `push rbp`: save the caller's frame pointer.
2. `mov rbp, rsp`: `rbp` (the **frame pointer**) now marks this frame. It stays fixed while `rsp`
   moves.
3. `sub rsp, N`: reserve `N` bytes for locals, rounded so `rsp` stays 16-byte aligned for calls.

Locals live at negative offsets from `rbp` (`[rbp-0x4]`); the caller's saved `rbp` is at `[rbp]`,
the return address at `[rbp+8]`, and any arguments passed on the stack from `[rbp+16]` upward.
Before `ret`, the **epilogue** undoes the prologue: `leave` is shorthand for `mov rsp, rbp` then
`pop rbp`, which discards every local at once.

<Diagram title="A -O0 frame, offsets from rbp" accent="violet" caption="Higher addresses on top. Everything above rbp belongs to the caller's side of the call.">
  <DiagramNode title="[rbp+16] and up">Stack arguments (7th integer argument onward on System V).</DiagramNode>
  <DiagramNode title="[rbp+8]">Return address, pushed by the caller's call.</DiagramNode>
  <DiagramNode title="[rbp]" accent>Caller's rbp, saved by push rbp. rbp points here.</DiagramNode>
  <DiagramNode title="[rbp-1] down to [rsp]">Locals and spilled arguments of this call.</DiagramNode>
</Diagram>

Because each frame stores the previous `rbp`, the saved values form a linked list from the newest
frame to the oldest. Walking it is the simplest way a debugger or profiler can produce a backtrace.

This program shows the whole shape (GCC 15.2, `-O0 -fno-asynchronous-unwind-tables
-fcf-protection=none -masm=intel`, x86-64 Linux, `square` in a separate file):

```nasm title="sum_sq from sumsq.c"
; int sum_sq(int a, int b) { int s = square(a); return s + square(b); }
sum_sq:
    push rbp                       ; prologue 1: save caller's rbp
    mov  rbp, rsp                  ; prologue 2: anchor this frame
    sub  rsp, 32                   ; prologue 3: room for locals, keeps 16-byte alignment
    mov  DWORD PTR -20[rbp], edi   ; spill a
    mov  DWORD PTR -24[rbp], esi   ; spill b
    mov  eax, DWORD PTR -20[rbp]
    mov  edi, eax
    call square
    mov  DWORD PTR -4[rbp], eax    ; s lives at rbp-4
    mov  eax, DWORD PTR -24[rbp]
    mov  edi, eax
    call square
    mov  edx, DWORD PTR -4[rbp]
    add  eax, edx                  ; return value in eax
    leave                          ; epilogue: rsp = rbp; pop rbp
    ret
```

[A Call Traced Step by Step](./worked-call-trace.md) runs this program instruction by instruction
with the stack drawn live.

## Optimised frames look different

At `-O1` and above GCC enables `-fomit-frame-pointer` (GCC manual, "Optimize Options"), so `rbp`
becomes an ordinary register and locals are addressed from `rsp`, or kept in registers and never
stored at all. A small function that calls nothing often has no frame:

```nasm title="max3.c, gcc 15.2 -O2"
max3:                 ; no push rbp, no sub rsp: everything stays in registers
    cmp    esi, edx
    mov    eax, edi
    cmovl  esi, edx
    cmp    esi, edi
    cmovge eax, esi
    ret
```

Without frame pointers, debuggers and profilers unwind the stack from separate unwind tables
(`.eh_frame`, generated from the `.cfi_*` directives you see in `-S` output). Some distributions and
profiling setups build with `-fno-omit-frame-pointer` to make cheap stack walking possible again.

Other ISAs keep the same idea with a different mechanism. On AArch64, `bl` (branch with link)
writes the return address into register `x30`, the **link register**, instead of pushing it; a
function that calls others saves `x30` itself. Clang 21 `-O2 --target=aarch64-linux-gnu` starts such
a function with `stp x29, x30, [sp, #-32]!`: store the frame pointer and link register as a pair.

## Pitfalls

- **Thinking "top" means the highest address.** On x86-64 the top of the stack is its lowest
  address, and `push` decreases `rsp`. Memory dumps show the newest data first when sorted ascending.
- **Returning a pointer to a local.** The frame is abandoned at `ret`; the next call reuses those
  bytes. The pointer still points somewhere valid-looking, which is why the bug survives testing.
- **Trusting memory below `rsp`.** Anything there can be overwritten by the next `call`, a signal
  handler, or (outside the red zone of the [System V ABI](./system-v-amd64-abi.md)) at any time.
- **Unbalanced `push`/`pop` in hand-written code.** `ret` pops whatever is on top. One missing `pop`
  and the function "returns" to a data value.
- **Writing past the end of a local array.** Higher addresses hold the saved `rbp` and the return
  address, so an overflow upward overwrites exactly the values `ret` trusts. Compilers add a
  **stack canary** against this; [Recognising Calls and Frames](../reading-disassembly/recognising-calls-and-frames.md)
  shows what it looks like.
- **Unbounded recursion.** Each call costs a frame. Recursion depth is limited by the stack size,
  not by the heap.

## Recall

<Arrange title="Put an -O0 function's life in order" items={["call pushes the return address", "push rbp", "mov rbp, rsp", "sub rsp, N for locals", "body runs, locals at [rbp-k]", "leave (mov rsp, rbp; pop rbp)", "ret pops the return address into rip"]} />

<Recall
  invariant="The stack grows down. push = rsp-=8 then store; pop = load then rsp+=8; call = push next rip + jmp; ret = pop rip."
  costs={[["Frame setup at -O0", "push rbp; mov rbp, rsp; sub rsp, N"], ["Frame teardown", "leave; ret"], ["Optimised leaf function", "often no frame at all"]]}
  reachFor="Reading a backtrace, a crash at ret, or any listing that touches rsp or rbp."
  trap="ret trusts whatever 8 bytes are at [rsp]. An unbalanced push or an overflowing local array turns into a jump to a wrong address." />

## References

- Intel, [64 and IA-32 Architectures Software Developer's Manuals](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html): Vol. 1 chapter 6 (procedure calls, the stack, CALL and RET); Vol. 2 entries for `PUSH`, `POP`, `CALL`, `RET`, `LEAVE`.
- GCC, [Optimize Options](https://gcc.gnu.org/onlinedocs/gcc/Optimize-Options.html): `-fomit-frame-pointer`.
- Listings: GCC 15.2.0, `-O0` and `-O2`, `-masm=intel -fno-asynchronous-unwind-tables -fcf-protection=none`, x86-64 Linux; AArch64 prologue from Clang 21.1.8 `-O2 --target=aarch64-linux-gnu`.

## Related Pages

- [System V AMD64 ABI](./system-v-amd64-abi.md): which registers carry arguments, who saves what, the alignment rule and the red zone.
- [A Call Traced Step by Step](./worked-call-trace.md): this page's frame, executed one instruction at a time.
- [Stacks and Queues](../../algorithms/data-structures/stacks-and-queues.md): the LIFO structure the hardware stack implements.
