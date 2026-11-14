---
id: what-sorting-buys
title: "What Sorting Buys"
sidebar_label: "What Sorting Buys"
sidebar_position: 0
tags: [computer-science, algorithms, sorting]
---

# What Sorting Buys

Sorting is the most-studied problem in the field, and not because arranging things in order is
especially useful on its own. It is studied because it is the smallest problem where every major
algorithmic idea shows up in a form you can hold in your head: incremental construction, divide and
conquer, using a data structure to do the work, and the difference between average and worst case.

You will almost never write one. You will constantly need to know which one your language calls, and
why it made that choice.

## What "sorted" buys you, and what it costs

An unsorted collection of n items answers "is x present?" in $O(n)$ — you have to look at everything,
because any unexamined element might be the one you want. A **sorted** collection answers the same
question in $O(\log n)$ via [binary search](../searching/binary-search.md), because each comparison
eliminates half of what remains. That is the entire economic case for sorting: it turns every future
search from linear into logarithmic.

It is not free. Getting to sorted costs $O(n \log n)$ at best for a comparison-based sort — see
[the lower bound](#the-lower-bound) below — so sorting is a trade of one upfront $O(n \log n)$ payment
for many cheap $O(\log n)$ searches afterward. Sort once and search once, and you have done strictly
more work than a single $O(n)$ linear scan would have cost. Sort once and search **m** times, and the
trade wins as soon as `n log n + m log n < mn` — which for any real m greater than a small constant is
almost immediately. This is why a database builds an index (a sorted structure, or a
[hash table](../data-structures/hash-tables.md) with a different trade) once and reuses it for millions
of lookups, rather than scanning the table fresh every time. It is also why sorting data you will only
ever scan once, or search zero times, is pure waste — the upfront cost is real and it does not pay for
itself without repeated reads.

## At a Glance

| Algorithm | Best | Average | Worst | Space | Stable | Adaptive |
|---|---|---|---|---|---|---|
| [Bubble](./bubble-sort.md) | $O(n)$ | $O(n^2)$ | $O(n^2)$ | $O(1)$ | Yes | Yes |
| [Selection](./selection-sort.md) | $O(n^2)$ | $O(n^2)$ | $O(n^2)$ | $O(1)$ | No | No |
| [Insertion](./insertion-sort.md) | $O(n)$ | $O(n^2)$ | $O(n^2)$ | $O(1)$ | Yes | Yes |
| [Mergesort](./mergesort.md) | $O(n \log n)$ | $O(n \log n)$ | $O(n \log n)$ | $O(n)$ | Yes | No |
| [Quicksort](./quicksort.md) | $O(n \log n)$ | $O(n \log n)$ | $O(n^2)$ | $O(\log n)$ | No | No |
| [Heapsort](./heapsort.md) | $O(n \log n)$ | $O(n \log n)$ | $O(n \log n)$ | $O(1)$ | No | No |
| [Counting/Radix](./counting-radix-bucket-sort.md) | $O(n + k)$ | $O(n + k)$ | $O(n + k)$ | $O(n + k)$ | Yes | No |

Two columns there matter more than most treatments admit:

- **Stable** — equal elements keep their original relative order. This is what lets you sort by one
  key, then another, and have the first act as a tie-breaker. Losing stability silently changes
  results in ways tests rarely catch.
- **Adaptive** — runs faster on data that is already partly ordered. Real data very often is, and
  this is why [Timsort](./choosing-a-sort.md) exists.

## The Lower Bound

No comparison-based sort can beat **$Ω(n \log n)$** in the worst case. The argument is short: there are
`n!` possible orderings, each comparison yields one bit, and distinguishing `n!` cases needs at least
$\log_2(n!) \approx n \log_2 n$ bits.

This bounds a *model*, not the problem. Counting sort, radix sort and bucket sort look at the values
themselves rather than only comparing them, and reach $O(n)$ — by assuming the keys are integers in a
bounded range, or fixed-width. Every escape from the bound is paid for with an assumption about the
data. See [Counting, Radix & Bucket Sort](./counting-radix-bucket-sort.md) for the mechanism.

## Mechanism

### Tracing one input through the whole folder

Every page in this folder that sorts a small array traces the same input, `[5, 1, 8, 3]`, so the
algorithms are directly comparable rather than each defining its own example:

```text
input = [5, 1, 8, 3]     (3 inversions: (5,1), (5,3), (8,3))

bubble sort:     3 swaps, one per inversion, 3 passes (the last confirms no swaps remain)
selection sort:  3 swaps, one per round, regardless of which inversions they resolve
insertion sort:  shifts proportional to inversions per new key: 1 shift, 0 shifts, 2 shifts
mergesort:       splits to [5,1] and [8,3], merges each half, then merges [1,5] and [3,8]
quicksort:       Lomuto partition on pivot 3 places it at index 1: [1, 3, 8, 5], recurse on [8,5]
heapsort:        heapify to [8,3,5,1], then extract-max repeatedly: 8, then 5, then 3, then 1
result:          [1, 3, 5, 8]
```

Every algorithm reaches the same four-element output; what differs is which resource each one spends
to get there — comparisons, swaps, or extra memory — and that is exactly what each page's own trace,
Core Concepts table, and Recall card make precise.

Reading the folder in position order tells one continuous story: bubble and selection sort establish
the quadratic baseline and its two failure modes (too many swaps, or no early exit); insertion sort
shows that the *same* asymptotic class can still be the right practical choice at small n; mergesort
and quicksort show the two ways to apply divide-and-conquer to the same problem; heapsort shows a data
structure substituted in for a linear scan; counting/radix/bucket sort show what happens when the
comparison model is abandoned outright; and quickselect and external sorting show that "sort
everything" is itself often more work than the problem actually requires.

## Same Input, Three Operations

Three pages across the algorithms folders trace the same four numbers, `[5, 1, 8, 3]`, deliberately — not because the
example is special, but because reusing it turns three unrelated pages into a comparison device. Once
you have watched `[5, 1, 8, 3]` get sorted, you recognise it instantly when it shows up again being
searched or heapified, and you can compare *what changes* rather than re-reading a new input from
scratch:

```text
[Insertion Sort]   [5, 1, 8, 3] --shift 5 right--> [1, 5, 8, 3] --shift 8,5 right--> [1, 3, 5, 8]
[Linear Search]    [5, 1, 8, 3] --scan for 8-->     hit at index 2, after 3 comparisons
[Heaps]            [5, 1, 8, 3] --heapify (min)-->  [1, 3, 8, 5]   (every parent <= its children)
```

- [Insertion Sort](./insertion-sort.md) shifts `5` and `8` one slot right as `1` and `3` find
  their place, ending sorted.
- [Linear Search](../searching/linear-search.md) scans the same four values left to right looking for
  `8`, finding it on the third comparison — no reordering, just a scan.
- [Heaps](../data-structures/heaps.md) reorganises the same values into heap order, not sorted order:
  `[1, 3, 8, 5]` satisfies "every parent is smaller than its children" without being fully sorted.

Three different operations, one shared starting point — the differences in what happens to the array
are the point, not the array itself.

## Recall

<Recall
  invariant="Sorting trades one upfront O(n log n) comparison-based cost for turning every future search from O(n) into O(log n) — a trade that only pays off if the data is searched more than roughly log n times afterward."
  costs={[
    ["comparison-sort lower bound (worst)", "O(n log n)"],
    ["linear scan of unsorted data, per search", "O(n)"],
    ["binary search of sorted data, per search", "O(log n)"],
    ["bounded-key sorts (counting/radix, worst)", "O(n + k)"],
  ]}
  reachFor="You are about to search the same collection more than a handful of times, or you need a total order for its own sake (deduplication, merging, reporting)."
  trap="Sorting data that will only be scanned once. The O(n log n) upfront cost is real; a single linear pass over unsorted data is strictly cheaper than sorting it first and then scanning once."
/>

## References

- Cormen, Leiserson, Rivest & Stein, *Introduction to Algorithms*, 4th ed., Ch. 8 ("Sorting in Linear
  Time") — the decision-tree lower bound proof, and the linear-time sorts that sidestep it.
- Sedgewick & Wayne, *Algorithms*, 4th ed., Ch. 2 ("Sorting") — the elementary and efficient sorts
  covered in this folder, measured against each other empirically.

## Related Pages

- [Complexity & Analysis](../complexity/measuring-algorithm-cost.md) — where the lower-bound argument is developed.
- [Divide & Conquer](../problem-solving-patterns/divide-and-conquer.md) — the pattern behind mergesort and quicksort.
- [Heaps & Priority Queues](../data-structures/heaps.md) — the structure heapsort is built on.
- [Binary Search](../searching/binary-search.md) — the $O(\log n)$ payoff that sorting exists to enable.
