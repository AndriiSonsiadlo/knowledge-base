---
id: recognising-control-flow
title: Recognising Control Flow in Disassembly
sidebar_label: Recognising Control Flow
sidebar_position: 2
tags: [computer-science, assembly, low-level, x86-64, disassembly]
---

# Recognising Control Flow in Disassembly

A listing is a flat sequence of instructions, but the program it came from has `if`s, loops and
`switch`es. Machine code has no such structures: only compares, conditional jumps and unconditional
jumps. Reading disassembly quickly means recognising the few fixed shapes compilers build from those
jumps, so you can see "a loop over an array" instead of thirty instructions.

**Prerequisites:** [Disassembly Tools and Setup](./tools-and-setup.md) and the flags section of
[x86-64 Registers and Instructions](../registers-and-instructions.md).

## Jumps divide code into basic blocks

A **basic block** is a run of instructions entered only at the top and left only at the bottom.
Every jump ends a block, and every jump target starts one. Draw the blocks and the arrows between
them (the **control-flow graph**) and the source structure reappears:

<Diagram title="The three shapes" accent="blue" caption="A forward conditional jump skips code (if). A backward jump repeats code (loop). A comparison against a range followed by an indexed jump or a bit test selects code (switch).">
  <DiagramRow>
    <DiagramNode icon="git-branch" title="if">cmp; jcc forward over the then-block</DiagramNode>
    <DiagramNode icon="repeat" title="loop" accent>body; cmp; jcc backward to the body</DiagramNode>
    <DiagramNode icon="shuffle" title="switch">range check, then a table, a bit mask, or a compare chain</DiagramNode>
  </DiagramRow>
</Diagram>

All listings: GCC 15.2, `gcc -O0` or `-O2 -c`, then `objdump -d -M intel --no-show-raw-insn`, x86-64
Linux; the `endbr64` first line is omitted.

## if: the jump tests the opposite condition

```c title="max3.c"
int max3(int a, int b, int c) {
    int m = a;
    if (b > m)
        m = b;
    if (c > m)
        m = c;
    return m;
}
```

```nasm title="max3.c, -O0"
 8: mov DWORD PTR [rbp-0x14],edi     ; a
 b: mov DWORD PTR [rbp-0x18],esi     ; b
 e: mov DWORD PTR [rbp-0x1c],edx     ; c
11: mov eax,DWORD PTR [rbp-0x14]
14: mov DWORD PTR [rbp-0x4],eax      ; m = a
17: mov eax,DWORD PTR [rbp-0x18]
1a: cmp eax,DWORD PTR [rbp-0x4]      ; compare b with m
1d: jle 25                           ; b <= m: skip the then-block
1f: mov eax,DWORD PTR [rbp-0x18]
22: mov DWORD PTR [rbp-0x4],eax      ; m = b
25: mov eax,DWORD PTR [rbp-0x1c]     ; second if starts here
28: cmp eax,DWORD PTR [rbp-0x4]
2b: jle 33
2d: mov eax,DWORD PTR [rbp-0x1c]
30: mov DWORD PTR [rbp-0x4],eax      ; m = c
33: mov eax,DWORD PTR [rbp-0x4]      ; return m
```

The source says "do this if `b > m`"; the jump says "skip this if `b <= m`". Compilers emit the
**inverted** condition because the jump's job is to go *around* the then-block. Translate back by
negating the jump: `jle` skip means `if (b > m)`. `jl`/`jle`/`jg`/`jge` mark signed comparisons;
`jb`/`jbe`/`ja`/`jae` unsigned.

An `else` adds one unconditional `jmp` at the end of the then-block that leaps over the else-block.
`sign(x)` returning -1, 0 or 1 at `-O0`:

```nasm title="sign.c, -O0"
 b: cmp DWORD PTR [rbp-0x4],0x0
 f: jns 18                 ; not negative: go to the else-if
11: mov eax,0xffffffff     ; return -1
16: jmp 2a                 ; then-block done: jump over the rest
18: cmp DWORD PTR [rbp-0x4],0x0
1c: jne 25
1e: mov eax,0x0            ; return 0
23: jmp 2a
25: mov eax,0x1            ; return 1
2a: pop rbp
```

At `-O2` both functions lose their jumps entirely. `max3` becomes two `cmov` (conditional move)
instructions, and `sign` becomes `test`, `setne`, `cmovs`:

```nasm title="max3.c, -O2"
4: cmp    esi,edx
6: mov    eax,edi
8: cmovl  esi,edx      ; esi = max(b, c)
b: cmp    esi,edi
d: cmovge eax,esi      ; eax = max(a, that)
10: ret
```

A `cmov` or `setcc` is an `if` the compiler made **branchless**: both values are computed and one is
kept, so there is nothing for the branch predictor to mispredict.

## Loops: look for the backward jump

```c title="loop.c"
int sum_array(const int *arr, int n) {
    int total = 0;
    for (int i = 0; i < n; i++)
        total += arr[i];
    return total;
}
```

Step through the `-O2` code with `arr = {5, 1, 4}` and `n = 3`, one instruction per step. The cells
are the array; `rdi` walks along it as a pointer, and `rdx` holds the address one past the cell
marked `last`.

<Trace title="sum_array at -O2, n = 3, one instruction per step" accent="green" code={["4:  test esi,esi", "6:  jle  30", "8:  movsxd rsi,esi", "b:  xor  eax,eax", "d:  lea  rdx,[rdi+rsi*4]", "20: add  eax,DWORD PTR [rdi]", "22: add  rdi,0x4", "26: cmp  rdi,rdx", "29: jne  20", "2b: ret", "30: xor  eax,eax", "32: ret"]} frames={[
  { cells: [5, 1, 4], marks: {"0": "rdi"}, active: [], line: 0, vars: {"n": 3, "eax": "?"}, note: "test esi,esi sets flags from n. n = 3 is positive." },
  { marks: {"0": "rdi"}, active: [], line: 1, vars: {"n": 3, "eax": "?"}, note: "jle 30 is not taken. Had n been 0 or negative it would jump to 30: and return 0 without entering the loop: the for-condition checked before the first pass." },
  { marks: {"0": "rdi"}, active: [], line: 2, vars: {"n": 3, "eax": "?"}, note: "movsxd rsi,esi: sign-extend n to 64 bits for address arithmetic." },
  { marks: {"0": "rdi"}, active: [], line: 3, vars: {"n": 3, "eax": 0}, note: "xor eax,eax: total = 0." },
  { marks: {"0": "rdi", "2": "last"}, active: [], line: 4, vars: {"n": 3, "eax": 0}, note: "lea rdx,[rdi+rsi*4]: rdx = &arr[3], one past the last element. The index i has disappeared; the pointer is the counter." },
  { marks: {"0": "rdi", "2": "last"}, active: [0], done: [], line: 5, vars: {"n": 3, "eax": 5}, note: "add eax,[rdi]: total += arr[0] = 5, so total = 5." },
  { marks: {"1": "rdi", "2": "last"}, active: [], done: [0], line: 6, vars: {"n": 3, "eax": 5}, note: "add rdi,4: rdi now points at arr[1]." },
  { marks: {"1": "rdi", "2": "last"}, active: [], done: [0], line: 7, vars: {"n": 3, "eax": 5}, note: "cmp rdi,rdx: not equal yet." },
  { marks: {"1": "rdi", "2": "last"}, active: [], done: [0], line: 8, vars: {"n": 3, "eax": 5}, note: "jne 20 jumps backward to the body. That backward edge is what makes this a loop." },
  { marks: {"1": "rdi", "2": "last"}, active: [1], done: [0], line: 5, vars: {"n": 3, "eax": 6}, note: "add eax,[rdi]: total += arr[1] = 1, so total = 6." },
  { marks: {"2": "rdi, last"}, active: [], done: [0, 1], line: 6, vars: {"n": 3, "eax": 6}, note: "add rdi,4: rdi now points at arr[2]." },
  { marks: {"2": "rdi, last"}, active: [], done: [0, 1], line: 7, vars: {"n": 3, "eax": 6}, note: "cmp rdi,rdx: not equal yet." },
  { marks: {"2": "rdi, last"}, active: [], done: [0, 1], line: 8, vars: {"n": 3, "eax": 6}, note: "jne 20 jumps backward to the body. That backward edge is what makes this a loop." },
  { marks: {"2": "rdi, last"}, active: [2], done: [0, 1], line: 5, vars: {"n": 3, "eax": 10}, note: "add eax,[rdi]: total += arr[2] = 4, so total = 10." },
  { marks: {}, active: [], done: [0, 1, 2], line: 6, vars: {"n": 3, "eax": 10}, note: "add rdi,4: rdi now equals rdx, one past the last element." },
  { marks: {}, active: [], done: [0, 1, 2], line: 7, vars: {"n": 3, "eax": 10}, note: "cmp rdi,rdx: equal: ZF = 1." },
  { marks: {}, active: [], done: [0, 1, 2], line: 8, vars: {"n": 3, "eax": 10}, note: "jne falls through: the loop is over." },
  { marks: {}, active: [], done: [0, 1, 2], line: 9, vars: {"n": 3, "eax": 10}, note: "ret returns total = 10 in eax." },
]} />

The `-O0` version keeps `i` and is more literal, but has the same skeleton: a `jmp` forward to the
condition at the bottom, then the body, then `cmp` and a backward `jl`:

```nasm title="loop.c, -O0"
 f: mov DWORD PTR [rbp-0x8],0x0     ; total = 0
16: mov DWORD PTR [rbp-0x4],0x0     ; i = 0
1d: jmp 3c                          ; go test the condition first
1f: mov eax,DWORD PTR [rbp-0x4]     ; body: load i
22: cdqe                            ; sign-extend i to 64 bits
24: lea rdx,[rax*4+0x0]             ; i * sizeof(int)
2c: mov rax,QWORD PTR [rbp-0x18]
30: add rax,rdx                     ; &arr[i]
33: mov eax,DWORD PTR [rax]
35: add DWORD PTR [rbp-0x8],eax     ; total += arr[i]
38: add DWORD PTR [rbp-0x4],0x1     ; i++
3c: mov eax,DWORD PTR [rbp-0x4]
3f: cmp eax,DWORD PTR [rbp-0x1c]
42: jl  1f                          ; i < n: back to the body
```

Recognise a loop by these parts: an induction variable (`i`, or a pointer), its increment, a compare
against a bound, and a jump to a lower address. `while` and `for` produce the same shape; `do-while`
lacks the initial guard.

## switch: a range check, then a selection

```c title="sw.c"
int days_in(int month) {
    switch (month) {
    case 2: return 28;
    case 4: case 6: case 9: case 11: return 30;
    default: return 31;
    }
}
```

At `-O0` GCC emits a chain of compares, sorted to binary-search the case values. At `-O2` it turns
the case set into a **bit mask**:

```nasm title="sw.c, -O2"
 4: cmp  edi,0xb
 7: ja   30              ; month > 11 (unsigned, so negatives too): default
 9: mov  eax,0x1
 e: mov  ecx,edi
10: shl  rax,cl          ; rax = 1 << month
13: test eax,0xa50       ; 0xa50 = bits 4, 6, 9, 11 set
18: mov  eax,0x1e        ; 30
1d: jne  35              ; month is one of 4, 6, 9, 11: return 30
1f: xor  eax,eax
21: cmp  edi,0x2
24: setne al
27: lea  eax,[rax+rax*2+0x1c]   ; 28 + 3 * (month != 2): 28 or 31
2b: ret
2c: nop  DWORD PTR [rax+0x0]  ; padding so the next block starts at 0x30
30: mov  eax,0x1f        ; default: 31
35: ret
```

The giveaways: one unsigned `cmp`/`ja` against the largest case (it catches both too-large and
negative values in one test), followed by a constant that encodes the cases. With many dense cases
that each run different code, compilers instead emit a **jump table**: an indexed `jmp` through
an array of addresses, such as `jmp QWORD PTR [rax*8+table]` or a load from a table followed by
`jmp rax` in position-independent code.

## Pitfalls

- **Reading the jump condition as the source condition.** It is usually the negation.
- **Forgetting which instruction set the flags.** `jcc` reads the last flag-setting instruction,
  which may be `test`, `and`, `sub` or `add`, not only `cmp`.
- **Missing a loop because it has no counter.** Optimised loops often count with a pointer
  (`rdi` above) or count down to zero.
- **Taking alignment padding for code.** The `nop` and `data16 cs nop` before a loop head align it;
  they never execute on the hot path.
- **Expecting one branch per `if` at `-O2`.** Branchless `cmov`/`setcc` code and merged conditions
  remove them.

## Recall

<Arrange title="Match the shape to the source construct" slots={["cmp; jle forward over a block", "jcc to a lower address", "cmp; ja default, then a mask or table", "cmovl / cmovge", "jmp at the end of a then-block"]} items={["if (the jump is the negated condition)", "a loop's back edge", "switch", "a branchless if", "the start of an else"]} />

<Recall
  invariant="if = forward jcc on the inverted condition; loop = backward jcc; switch = range check then mask, table or compare chain."
  costs={[["-O0", "one statement, one block; conditions literal"], ["-O2 if", "often cmov/setcc, no branch"], ["-O2 loop", "pointer induction, guard before the loop"]]}
  reachFor="Turning any function listing back into its source shape before reading it line by line."
  trap="Reading jle as 'if less or equal' in the source. The block it skips runs when the condition is false." />

## References

- Intel SDM Vol. 2: `Jcc`, `CMOVcc`, `SETcc`; Vol. 1 Appendix B (condition codes).
- Listings: GCC 15.2.0 and binutils 2.46, x86-64 Linux, flags stated above.

## Related Pages

- [Recognising Calls and Frames](./recognising-calls-and-frames.md): the other half of reading a function.
- [Pipelining](../../cpu-architecture/pipelining.md): why mispredicted branches cost cycles, and so why compilers go branchless.
