---
id: recognising-calls-and-frames
title: Recognising Calls and Frames in Disassembly
sidebar_label: Recognising Calls and Frames
sidebar_position: 3
tags: [computer-science, assembly, low-level, x86-64, disassembly]
---

# Recognising Calls and Frames in Disassembly

Most of a real function's instructions exist to talk to other functions: setting up arguments,
saving registers that must survive a call, building and tearing down a frame. Once you can spot
that bookkeeping and set it aside, the few instructions that do the actual work stand out. This
page shows the patterns calls and frames leave in optimised code, and two that surprise people:
the tail call and the stack canary.

**Prerequisites:** [Recognising Control Flow](./recognising-control-flow.md) and
[The System V AMD64 Calling Convention](../calling-conventions/system-v-amd64-abi.md).

All listings: GCC 15.2 `-O0` or `-O2 -c`, `objdump -d -r -M intel --no-show-raw-insn`, x86-64 Linux,
`endbr64` omitted. `lookup` and `log_value` are defined in another file.

## Read a function in three layers

<Diagram title="Peel the bookkeeping off first" accent="violet" caption="The prologue and epilogue mirror each other. Argument setup sits right before each call; the result is read from rax right after it.">
  <DiagramNode icon="layers" title="Prologue">push of callee-saved registers, sub rsp, canary load</DiagramNode>
  <DiagramArrow />
  <DiagramNode icon="cpu" title="Body" accent>argument registers filled, call, rax/eax consumed; the real work</DiagramNode>
  <DiagramArrow />
  <DiagramNode icon="layers" title="Epilogue">canary check, add rsp, pops in reverse order, ret</DiagramNode>
</Diagram>

## A call site: arguments in, result out

```c
int twice_lookup(int key) { return lookup(key) + lookup(key + 1); }
```

```nasm title="twice_lookup, -O2"
 4: push   rbp                 ; prologue: two callee-saved registers we will use
 5: push   rbx
 6: mov    ebx,edi             ; key must survive the first call: keep it in rbx
 8: sub    rsp,0x8             ; 8 + 16 pushed + 8 = 32: rsp aligned for the calls
 c: call   11 <twice_lookup+0x11>
         d: R_X86_64_PLT32 lookup-0x4    ; relocation: the real target is lookup
11: lea    edi,[rbx+0x1]       ; argument for the second call: key + 1
14: mov    ebp,eax             ; first result must survive the second call: into rbp
16: call   1b <twice_lookup+0x1b>
        17: R_X86_64_PLT32 lookup-0x4
1b: add    rsp,0x8             ; epilogue
1f: add    eax,ebp             ; the only "real" instruction: result1 + result2
21: pop    rbx
22: pop    rbp
23: ret
```

How to read it:

- **Arguments are the writes to `edi`, `esi`, `edx`... just before a `call`.** The first call needs
  no setup at all: `key` is already in `edi` from the caller.
- **The result is `eax` right after the call.** Here it is moved to `ebp` because `eax` will be
  overwritten by the second call.
- **Callee-saved registers reveal what lives across calls.** `rbx` holds `key`, `rbp` holds the first
  result. At `-O2`, `rbp` is just another register, not a frame pointer.
- **Pops mirror pushes** in reverse order. Matching them confirms where the epilogue starts.

## Tail calls: jmp instead of call

```c
int forward(int key) { return lookup(key * 2); }
```

```nasm title="forward, -O2"
34: add    edi,edi             ; key * 2, already in the argument register
36: jmp    3b <forward+0xb>
        37: R_X86_64_PLT32 lookup-0x4
```

When the last thing a function does is return another function's result, the compiler can `jmp` to it
instead of `call` plus `ret`. `lookup` then returns directly to `forward`'s caller, using the return
address already on the stack. This is a **tail call**. Consequence for debugging: `forward` will not
appear in a backtrace taken inside `lookup`.

## Indirect calls: the target is in a register

```c
int apply(int (*fn)(int), int x) { return fn(x) + 1; }
```

```nasm title="apply, -O2"
44: sub    rsp,0x8             ; alignment only
48: mov    rax,rdi             ; fn arrived as the first argument
4b: mov    edi,esi             ; x becomes fn's first argument
4d: call   rax                 ; target known only at run time
4f: add    rsp,0x8
53: add    eax,0x1
56: ret
```

`call rax` or `call QWORD PTR [rax+0x10]` means a function pointer, a C++ virtual call (a load from
the object's vtable first), or a call through the PLT/GOT. A static disassembler cannot name the
target; a debugger can, by reading the register when execution reaches it.

## Stack canaries guard the return address

```c
int fill(int n) {
    char buf[64];
    for (int i = 0; i < n && i < 64; i++) buf[i] = (char)i;
    log_value(buf[n / 2]);
    return n;
}
```

```nasm title="fill, -O2 (loop elided)"
64: push   rbx
65: mov    ebx,edi
67: sub    rsp,0x50                       ; 64-byte buf plus the canary slot
6b: mov    rax,QWORD PTR fs:0x28          ; load the per-thread canary
74: mov    QWORD PTR [rsp+0x48],rax       ; store it just above buf
79: xor    eax,eax                        ; wipe it from the register
   ...                                    ; the loop fills buf at [rsp]
c1: call   log_value
c6: mov    rax,QWORD PTR [rsp+0x48]       ; reload the stored copy
cb: sub    rax,QWORD PTR fs:0x28          ; compare with the original
d4: jne    de                             ; different: the stack was overwritten
d6: add    rsp,0x50
da: mov    eax,ebx
dc: pop    rbx
dd: ret
de: call   __stack_chk_fail               ; aborts the program
```

A local array makes GCC (Ubuntu builds enable `-fstack-protector-strong` by default) place a random
value, the **canary**, between the locals and the saved registers and return address. Overflowing
`buf` upward must overwrite the canary before it reaches the return address, and the check before
`ret` catches it. Recognise it by the `fs:0x28` load at the top and the `__stack_chk_fail` call at the
bottom; both are bookkeeping, not program logic.

## The same function at -O0

At `-O0` the shape is fully regular, which makes it the easiest place to learn the layers:
`push rbp; mov rbp, rsp; sub rsp, N` on entry, each argument spilled to `[rbp-N]`, and
`leave; ret` at the end. `twice_lookup` at `-O0` saves `rbx` with an extra `push rbx` after
`mov rbp, rsp` and restores it with `mov rbx, QWORD PTR [rbp-0x8]` before `leave`.
[A Call Traced Step by Step](../calling-conventions/worked-call-trace.md) executes such a frame
instruction by instruction.

## Pitfalls

- **Taking `call <next instruction>` in a `.o` as real.** Without `-r` the target is unresolved.
- **Expecting every called function in the backtrace.** Tail calls and inlining remove frames.
- **Treating `rbp` as a frame pointer at `-O2`.** Without `push rbp; mov rbp, rsp` it is an ordinary
  callee-saved register holding a value.
- **Assuming the argument setup is next to the call.** The compiler may compute an argument early, or
  it may already be in place from the caller, as in `twice_lookup`.
- **Reading the canary as program data.** `fs:0x28` is the thread's canary slot on x86-64 Linux, not
  a variable of the program.

## Recall

<Arrange title="Match the pattern to what it means" slots={["mov edi, ... right before call", "eax read right after call", "push rbx in the prologue", "jmp to another function at the end", "call rax", "mov rax, fs:0x28"]} items={["setting the first argument", "using the return value", "rbx holds a value across a call", "tail call", "call through a function pointer", "stack canary setup"]} />

<Recall
  invariant="Prologue and epilogue mirror; arguments are register writes just before call; the result is rax just after; callee-saved registers hold values across calls."
  costs={[["Tail call", "jmp, no new frame, missing from backtraces"], ["Indirect call", "target only known at run time"], ["Stack canary", "two loads, a compare and a branch per protected function"]]}
  reachFor="Reading any optimised function: strip the call bookkeeping, then read what is left."
  trap="Treating the fs:0x28 canary code or alignment sub rsp as program logic." />

## References

- H. J. Lu et al., [System V AMD64 psABI](https://gitlab.com/x86-psABIs/x86-64-ABI): section 3.2 (calling sequence).
- GCC, [Instrumentation Options](https://gcc.gnu.org/onlinedocs/gcc/Instrumentation-Options.html): `-fstack-protector-strong`.
- Listings: GCC 15.2.0 (Ubuntu 15.2.0-16ubuntu1) and binutils 2.46, x86-64 Linux.

## Related Pages

- [The Call Stack](../calling-conventions/the-call-stack.md): why the return address sits where the canary protects it.
- [Reading Assembly Output (C++)](../../../programming/cpp/14-debugging-and-profiling/07-reading-assembly.md): virtual calls, `this` and mangled names.
