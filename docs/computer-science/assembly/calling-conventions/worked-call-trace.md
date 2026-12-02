---
id: worked-call-trace
title: A Call Traced Step by Step
sidebar_label: Worked Call Trace
sidebar_position: 4
tags: [computer-science, assembly, low-level, x86-64, stack, calling-convention]
---

# A Call Traced Step by Step

The previous pages state the rules one at a time: `call` pushes, the prologue saves `rbp`, arguments
travel in `rdi` and `rsi`, the stack stays 16-byte aligned, a leaf may use the red zone. Rules read
separately are easy to forget. This page runs one small program through all of them at once, one
instruction per step, with the stack and registers drawn after every instruction, so you can watch
frames appear and disappear.

**Prerequisites:** [The Call Stack](./the-call-stack.md) and
[The System V AMD64 Calling Convention](./system-v-amd64-abi.md).

## The program

```c title="sumsq.c"
int square(int x);           /* defined in sq.c: int square(int x) { return x * x; } */

int sum_sq(int a, int b) {
    int s = square(a);
    return s + square(b);
}

int main(void) {
    return sum_sq(3, 4);
}
```

```bash
gcc -O0 -fno-asynchronous-unwind-tables -fcf-protection=none -fno-pie -no-pie sumsq.c sq.c -o sumsq
./sumsq; echo $?          # prints 25
objdump -d -M intel --no-show-raw-insn sumsq
```

Why these flags: `-O0` keeps every variable on the stack so each rule is visible; `-fno-pie -no-pie`
gives fixed code addresses (`0x401106` and so on) that match the listing; the other two remove
unwind directives and the `endbr64` marker. `square` lives in a second file on purpose: when GCC can
see that a callee in the same file needs no stack alignment, it may skip the padding (it reserved
24 bytes instead of 32 here), and this trace is meant to show the ABI-conforming case.

The code addresses below are the real ones from `objdump` (GCC 15.2, binutils 2.46, x86-64 Linux).
The stack addresses are **illustrative**: the real ones change every run because of address-space
layout randomisation, so the trace uses short made-up addresses (`e0d8` and so on) with the true
distances between them.

## The trace

Play it, or step with the arrow buttons (Left/Right keys work when a control has focus). The
listing marks the instruction just executed; the column is the stack, highest address on top, with
`rsp` and `rbp` marked; the chips are register values after the instruction. Faded slots are below
`rsp`.

<Trace title="main calls sum_sq, which calls square twice" accent="violet" layout="column" speed={1600} code={["<main>:", "401132  push rbp", "401133  mov  rbp, rsp", "401136  mov  esi, 0x4", "40113b  mov  edi, 0x3", "401140  call 401106 <sum_sq>", "401145  pop  rbp", "401146  ret", "<sum_sq>:", "401106  push rbp", "401107  mov  rbp, rsp", "40110a  sub  rsp, 0x20", "40110e  mov  [rbp-0x14], edi", "401111  mov  [rbp-0x18], esi", "401114  mov  eax, [rbp-0x14]", "401117  mov  edi, eax", "401119  call 401147 <square>", "40111e  mov  [rbp-0x4], eax", "401121  mov  eax, [rbp-0x18]", "401124  mov  edi, eax", "401126  call 401147 <square>", "40112b  mov  edx, [rbp-0x4]", "40112e  add  eax, edx", "401130  leave", "401131  ret", "<square>:", "401147  push rbp", "401148  mov  rbp, rsp", "40114b  mov  [rbp-0x4], edi", "40114e  mov  eax, [rbp-0x4]", "401151  imul eax, eax", "401154  pop  rbp", "401155  ret"]} frames={[
  { cells: ["return to libc"], labels: ["e0d8"], marks: {"0": "rsp"}, vars: {"rip": "401132", "rsp": "e0d8", "rbp": "libc's", "edi": "?", "esi": "?", "eax": "?", "edx": "?"}, note: "main has just been entered: call pushed the return address into libc, so rsp ends in 8 (16-byte aligned plus 8)." },
  { cells: ["return to libc", "saved rbp = libc's"], labels: ["e0d8", "e0d0"], marks: {"1": "rsp"}, active: [1], line: 1, vars: {"rip": "401133", "rsp": "e0d0", "rbp": "libc's", "edi": "?", "esi": "?", "eax": "?", "edx": "?"}, note: "Prologue, 1 of 2: push rbp saves the caller's frame pointer. rsp drops by 8." },
  { cells: ["return to libc", "saved rbp = libc's"], labels: ["e0d8", "e0d0"], marks: {"1": "rsp/rbp"}, line: 2, vars: {"rip": "401136", "rsp": "e0d0", "rbp": "e0d0", "edi": "?", "esi": "?", "eax": "?", "edx": "?"}, note: "Prologue, 2 of 2: rbp = rsp. rbp now anchors main's frame." },
  { cells: ["return to libc", "saved rbp = libc's"], labels: ["e0d8", "e0d0"], marks: {"1": "rsp/rbp"}, line: 3, vars: {"rip": "40113b", "rsp": "e0d0", "rbp": "e0d0", "edi": "?", "esi": "4", "eax": "?", "edx": "?"}, note: "Argument 2 goes in esi (System V: rdi, rsi, rdx, rcx, r8, r9)." },
  { cells: ["return to libc", "saved rbp = libc's"], labels: ["e0d8", "e0d0"], marks: {"1": "rsp/rbp"}, line: 4, vars: {"rip": "401140", "rsp": "e0d0", "rbp": "e0d0", "edi": "3", "esi": "4", "eax": "?", "edx": "?"}, note: "Argument 1 goes in edi. Neither argument touches the stack." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)"], labels: ["e0d8", "e0d0", "e0c8"], marks: {"1": "rbp", "2": "rsp"}, active: [2], line: 5, vars: {"rip": "401106", "rsp": "e0c8", "rbp": "e0d0", "edi": "3", "esi": "4", "eax": "?", "edx": "?"}, note: "call pushes the address of the next instruction (401145) and jumps to sum_sq. rsp was 16-byte aligned just before the call, as the ABI requires." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0"], labels: ["e0d8", "e0d0", "e0c8", "e0c0"], marks: {"1": "rbp", "3": "rsp"}, active: [3], line: 9, vars: {"rip": "401107", "rsp": "e0c0", "rbp": "e0d0", "edi": "3", "esi": "4", "eax": "?", "edx": "?"}, note: "sum_sq's prologue starts the same way: save main's rbp..." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0"], labels: ["e0d8", "e0d0", "e0c8", "e0c0"], marks: {"3": "rsp/rbp"}, line: 10, vars: {"rip": "40110a", "rsp": "e0c0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "?", "edx": "?"}, note: "...and point rbp at the saved copy. Every local is now a fixed offset below rbp." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "(unused)", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, active: [4, 5, 6, 7], line: 11, vars: {"rip": "40110e", "rsp": "e0a0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "?", "edx": "?"}, note: "Reserve 32 bytes for locals in one move. 32 keeps rsp 16-byte aligned for the calls to come." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = ?", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, active: [6], line: 12, vars: {"rip": "401111", "rsp": "e0a0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "?", "edx": "?"}, note: "-O0 spills each argument to the stack: a goes to rbp-0x14 (the upper half of slot e0a8)." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, active: [6], line: 13, vars: {"rip": "401114", "rsp": "e0a0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "?", "edx": "?"}, note: "b goes to rbp-0x18, the lower half of the same 8-byte slot." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, active: [6], line: 14, vars: {"rip": "401117", "rsp": "e0a0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "3", "edx": "?"}, note: "Load a back into eax: the round trip through memory is pure -O0 literalness." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, line: 15, vars: {"rip": "401119", "rsp": "e0a0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "3", "edx": "?"}, note: "Copy it into edi: square's first and only argument." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40111e (sum_sq)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098"], marks: {"3": "rbp", "8": "rsp"}, active: [8], line: 16, vars: {"rip": "401147", "rsp": "e098", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "3", "edx": "?"}, note: "call square: push the return address 40111e and jump." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40111e (sum_sq)", "saved rbp = e0c0"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090"], marks: {"3": "rbp", "9": "rsp"}, active: [9], line: 26, vars: {"rip": "401148", "rsp": "e090", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "3", "edx": "?"}, note: "square's prologue: save sum_sq's rbp." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40111e (sum_sq)", "saved rbp = e0c0"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090"], marks: {"9": "rsp/rbp"}, line: 27, vars: {"rip": "40114b", "rsp": "e090", "rbp": "e090", "edi": "3", "esi": "4", "eax": "3", "edx": "?"}, note: "rbp = rsp. square never calls anything, so it never moves rsp further." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40111e (sum_sq)", "saved rbp = e0c0", "x = 3 (red zone)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090", "e088"], marks: {"9": "rsp/rbp"}, active: [10], range: [0, 9], line: 28, vars: {"rip": "40114e", "rsp": "e090", "rbp": "e090", "edi": "3", "esi": "4", "eax": "3", "edx": "?"}, note: "x is stored at rbp-0x4, which is below rsp. That is legal only because of the 128-byte red zone a leaf function may use on System V." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40111e (sum_sq)", "saved rbp = e0c0", "x = 3 (red zone)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090", "e088"], marks: {"9": "rsp/rbp"}, active: [10], range: [0, 9], line: 29, vars: {"rip": "401151", "rsp": "e090", "rbp": "e090", "edi": "3", "esi": "4", "eax": "3", "edx": "?"}, note: "Load x into eax." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40111e (sum_sq)", "saved rbp = e0c0", "x = 3 (red zone)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090", "e088"], marks: {"9": "rsp/rbp"}, range: [0, 9], line: 30, vars: {"rip": "401154", "rsp": "e090", "rbp": "e090", "edi": "3", "esi": "4", "eax": "9", "edx": "?"}, note: "imul eax, eax: eax = 9, already in the return-value register." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40111e (sum_sq)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098"], marks: {"3": "rbp", "8": "rsp"}, line: 31, vars: {"rip": "401155", "rsp": "e098", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "9", "edx": "?"}, note: "Epilogue: pop rbp restores sum_sq's frame pointer. The red-zone value is now dead." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "(unused)", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, line: 32, vars: {"rip": "40111e", "rsp": "e0a0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "9", "edx": "?"}, note: "ret pops the return address into rip: execution continues in sum_sq at 40111e with eax = 9." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, active: [4], line: 17, vars: {"rip": "401121", "rsp": "e0a0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "9", "edx": "?"}, note: "s = square(a): the result is spilled to rbp-0x4. It must survive the next call, and eax will not." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, active: [6], line: 18, vars: {"rip": "401124", "rsp": "e0a0", "rbp": "e0c0", "edi": "3", "esi": "4", "eax": "4", "edx": "?"}, note: "Load b." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, line: 19, vars: {"rip": "401126", "rsp": "e0a0", "rbp": "e0c0", "edi": "4", "esi": "4", "eax": "4", "edx": "?"}, note: "b becomes square's argument." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40112b (sum_sq)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098"], marks: {"3": "rbp", "8": "rsp"}, active: [8], line: 20, vars: {"rip": "401147", "rsp": "e098", "rbp": "e0c0", "edi": "4", "esi": "4", "eax": "4", "edx": "?"}, note: "Second call: a new return address, 40112b, takes the same slot the first one used." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40112b (sum_sq)", "saved rbp = e0c0"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090"], marks: {"3": "rbp", "9": "rsp"}, active: [9], line: 26, vars: {"rip": "401148", "rsp": "e090", "rbp": "e0c0", "edi": "4", "esi": "4", "eax": "4", "edx": "?"}, note: "Same prologue, same addresses: square gets an identical frame." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40112b (sum_sq)", "saved rbp = e0c0"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090"], marks: {"9": "rsp/rbp"}, line: 27, vars: {"rip": "40114b", "rsp": "e090", "rbp": "e090", "edi": "4", "esi": "4", "eax": "4", "edx": "?"}, note: "rbp = rsp." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40112b (sum_sq)", "saved rbp = e0c0", "x = 4 (red zone)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090", "e088"], marks: {"9": "rsp/rbp"}, active: [10], range: [0, 9], line: 28, vars: {"rip": "40114e", "rsp": "e090", "rbp": "e090", "edi": "4", "esi": "4", "eax": "4", "edx": "?"}, note: "x = 4 in the red zone." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40112b (sum_sq)", "saved rbp = e0c0", "x = 4 (red zone)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090", "e088"], marks: {"9": "rsp/rbp"}, active: [10], range: [0, 9], line: 29, vars: {"rip": "401151", "rsp": "e090", "rbp": "e090", "edi": "4", "esi": "4", "eax": "4", "edx": "?"}, note: "Load x." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40112b (sum_sq)", "saved rbp = e0c0", "x = 4 (red zone)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098", "e090", "e088"], marks: {"9": "rsp/rbp"}, range: [0, 9], line: 30, vars: {"rip": "401154", "rsp": "e090", "rbp": "e090", "edi": "4", "esi": "4", "eax": "16", "edx": "?"}, note: "eax = 16." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)", "return to 40112b (sum_sq)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0", "e098"], marks: {"3": "rbp", "8": "rsp"}, line: 31, vars: {"rip": "401155", "rsp": "e098", "rbp": "e0c0", "edi": "4", "esi": "4", "eax": "16", "edx": "?"}, note: "pop rbp restores sum_sq's rbp." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, line: 32, vars: {"rip": "40112b", "rsp": "e0a0", "rbp": "e0c0", "edi": "4", "esi": "4", "eax": "16", "edx": "?"}, note: "ret: back in sum_sq at 40112b, eax = 16." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, active: [4], line: 21, vars: {"rip": "40112e", "rsp": "e0a0", "rbp": "e0c0", "edi": "4", "esi": "4", "eax": "16", "edx": "9"}, note: "Reload s = 9 from the stack into edx." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)", "saved rbp = e0d0", "s = 9", "(unused)", "a = 3 | b = 4", "(unused)"], labels: ["e0d8", "e0d0", "e0c8", "e0c0", "e0b8", "e0b0", "e0a8", "e0a0"], marks: {"3": "rbp", "7": "rsp"}, line: 22, vars: {"rip": "401130", "rsp": "e0a0", "rbp": "e0c0", "edi": "4", "esi": "4", "eax": "25", "edx": "9"}, note: "eax = 16 + 9 = 25: the return value is in place." },
  { cells: ["return to libc", "saved rbp = libc's", "return to 401145 (main)"], labels: ["e0d8", "e0d0", "e0c8"], marks: {"1": "rbp", "2": "rsp"}, line: 23, vars: {"rip": "401131", "rsp": "e0c8", "rbp": "e0d0", "edi": "4", "esi": "4", "eax": "25", "edx": "9"}, note: "leave = mov rsp, rbp then pop rbp: the locals are abandoned in one move and main's rbp is back." },
  { cells: ["return to libc", "saved rbp = libc's"], labels: ["e0d8", "e0d0"], marks: {"1": "rsp/rbp"}, line: 24, vars: {"rip": "401145", "rsp": "e0d0", "rbp": "e0d0", "edi": "4", "esi": "4", "eax": "25", "edx": "9"}, note: "ret to main at 401145, with eax = 25." },
  { cells: ["return to libc"], labels: ["e0d8"], marks: {"0": "rsp"}, line: 6, vars: {"rip": "401146", "rsp": "e0d8", "rbp": "libc's", "edi": "4", "esi": "4", "eax": "25", "edx": "9"}, note: "main's epilogue: pop rbp. The stack is exactly as it was on entry." },
  { cells: ["libc's frame"], labels: ["e0e0"], marks: {"0": "rsp"}, line: 7, vars: {"rip": "libc", "rsp": "e0e0", "rbp": "libc's", "edi": "4", "esi": "4", "eax": "25", "edx": "9"}, note: "ret pops the return address into libc. main returns 25, the process exit status." },
]} />

## What the trace shows

Four rules from the earlier pages appear in the trace:

1. **A frame is a prologue's work.** Each function pushes the old `rbp` and points `rbp` at it. The
   saved `rbp` values (`e0d0` in sum_sq's frame, `e0c0` in square's) are the links a debugger
   follows for a backtrace.
2. **Arguments never touched the stack on the way in.** `3` and `4` travelled in `edi` and `esi`.
   They only reached memory because `-O0` spills every argument into its frame; `-O2` would keep them
   in registers.
3. **Alignment was kept at each call.** Before `call sum_sq`, `rsp = e0d0`; before each `call square`,
   `rsp = e0a0`. Both end in `0`. `sum_sq` reserved 32 bytes rather than the 24 it needs because 24
   would leave `rsp` ending in `8`.
4. **`s` had to be stored.** `eax` held `9` after the first call, but `eax` is caller-saved and the
   second call returns its own value in it, so `sum_sq` spilled `s` to `[rbp-0x4]` across the call.
   An optimised build would keep it in a callee-saved register such as `rbx`, as `keep` does on the
   [System V page](./system-v-amd64-abi.md).

`square` never moved `rsp`: it stored `x` below `rsp` in the red zone. Both calls to `square` built
identical frames at identical addresses, because the stack is reused as soon as a call returns. That
reuse is why a pointer to a returned function's local seems to work until the next call overwrites it.

## Pitfalls when tracing by hand

- **Reading a register value before the instruction that sets it.** Each step shows state *after* the
  highlighted instruction. `rip` already names the next one.
- **Mixing up 4-byte locals and 8-byte slots.** `a` and `b` share one 8-byte slot (`[rbp-0x14]` and
  `[rbp-0x18]`). Offsets in the listing are byte offsets, not slot numbers.
- **Expecting the same addresses in your run.** Code addresses match with `-no-pie`; stack addresses
  will not, but the differences between them will.

## Recall

<Arrange title="Order what happens from main's call to square's return" items={["mov edi, 3 and mov esi, 4", "call sum_sq pushes 401145", "sum_sq: push rbp; mov rbp, rsp; sub rsp, 32", "a and b spilled to [rbp-0x14] and [rbp-0x18]", "call square pushes 40111e", "square stores x in the red zone and returns 9 in eax", "sum_sq stores s = 9 at [rbp-0x4]"]} />

<Recall
  invariant="Every call adds a return address; every prologue adds a saved rbp; every ret removes exactly what its call added."
  costs={[["main's frame", "16 bytes: return address and saved rbp"], ["sum_sq's frame", "48 bytes: return address, saved rbp, 32 for locals"], ["square's frame", "16 bytes plus 4 in the red zone"]]}
  reachFor="Any time a crash, backtrace or listing does not make sense: draw the stack slot by slot like this."
  trap="Forgetting that the second square call reuses the first one's stack bytes. Nothing on the stack outlives its frame." />

## References

- Listings: GCC 15.2.0 and GNU binutils 2.46 (`objdump`), flags as in "The program", x86-64 Linux. The trace frames were generated by a small script that applies each instruction's documented effect (Intel SDM Vol. 2) to the stack, starting from the illustrative `rsp = e0d8`.
- H. J. Lu et al., [System V AMD64 psABI](https://gitlab.com/x86-psABIs/x86-64-ABI): section 3.2.2 (alignment, red zone).

## Related Pages

- [Recognising Calls and Frames](../reading-disassembly/recognising-calls-and-frames.md): finding these same patterns in an optimised listing.
- [The Call Stack](./the-call-stack.md): the four stack instructions and the frame layout used here.
