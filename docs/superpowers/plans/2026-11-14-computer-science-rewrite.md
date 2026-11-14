# Computer Science section rewrite

Restructure and rewrite `docs/computer-science/` (about 155 pages) so a reader builds durable,
visual understanding of each topic. Remove the roadmap-style `intro.md` pages, fix the section
tree, rewrite every page to current best practice, and add interactive/animated components
where they make a concept easier to see and remember. Also fix two site-wide visual defects
(diagram arrows wrapping into empty space, doubled borders around code blocks in tabs).

Requested by the user 2026-11-14. No separate spec; this plan is the authority. Rulings below are provisional.

## Global Constraints

- Read root `CLAUDE.md`, `AUTHORING.md`, `docs/computer-science/CLAUDE.md` and `src/CLAUDE.md` (for component work) first. They bind.
- `docs/computer-science/algorithms/` also has its own design spec
  (`docs/superpowers/specs/2026-08-27-algorithms-depth-design.md`) and gate (`npm run check:algo`). Both still bind there.
- Never invent facts. Numbers (latencies, sizes, protocol fields, complexity bounds) need an official or cited source.
  Hedge implementation-specific claims and name the implementation.
- Code snippets compile/run as shown or are marked as fragments.
- One canonical home per concept. Grep `docs/` before writing (the Linux, embedded and C++ sections overlap heavily
  with OS, memory, networking, CPU topics): link to an existing owner rather than re-explaining.
- Teaching shape for each page: the problem the concept solves, the mental model (a diagram or interactive),
  the mechanism step by step, a worked example, common misconceptions or pitfalls, and a short recall block
  (`<Recall>` or equivalent) to support long-term retention. No filler, no roadmap prose.
- Topics too large for one page are split into a subfolder with an ordered sequence of pages. Each split keeps or
  redirects old URLs (update every inbound link in `docs/`; external inbound links come from `docs/linux`,
  `docs/embedded`; plans under `docs/superpowers/` are not rewritten).
- Folder landing pages: no `intro.md`. Each folder's `_category_.json` uses `link: {type: "generated-index", description: ...}`
  with a one-line description. The section root keeps one landing (navbar `to: "/docs/computer-science/intro"` in
  `docusaurus.config.js` must still resolve, or the navbar entry is updated in the same change).
- Interactive components: React in `src/components/`, registered in `src/theme/MDXComponents.js`, Biome-clean,
  typecheck-clean, keyboard accessible, respects `prefers-reduced-motion`, works in light and dark theme and at a
  390px viewport, no console errors, no new dependency without a stated need. Verified rendered in Windows Chrome
  over CDP (`$CHROME_CDP_URL`), never a Linux browser.
- Diagrams: `<Diagram>`; Mermaid only for sequence/state diagrams. No emojis anywhere.
- Gates per task: `flock /tmp/kb-build.lock npm run build`; for `src/` changes also `rtk run 'npm run lint'` and
  `npm run typecheck`; algorithms pages `npm run check:algo <path>`.
- Commits: one per self-contained change, `<type>: <what>`, one line, no trailers, no Co-Authored-By.

## Rulings

- "Eliminate intro pages" applies to `docs/computer-science/` only (the request was about this section).
- Execution waits for the C++ 14-15 branch to clear its reviews. Max two subagents run at once, user-imposed.
- Work happens on branch `cs-rewrite` from `master`, in a separate worktree so it does not collide with `cpp-14-15-rewrite`.

## Task 1: Diagram layout and tabs border fixes (src)
`<Diagram>` rows that overflow wrap so an arrow ends up pointing at empty space. Fix the component so a row that
does not fit switches to a top-to-bottom flow (or wraps with the arrow moving to the new line), with arrows always
connecting adjacent nodes. Remove the doubled thin border where a code block sits inside `<Tabs>`.
Verify on existing pages using wide rows and tabbed code, light/dark, 390px and desktop.

## Task 2: Interactive component kit (src)
Design and build a small set of reusable components the CS pages need, each with a demo usage. Candidates
(choose by what the pages actually need; justify each): a parameter-driven simulator (sliders/inputs change a
live visual, e.g. cache hit/miss, pipeline stages, TCP window), a step-through animator for algorithms and
state changes (play/pause/step, reduced-motion aware), a drag-and-arrange exercise (order layers, match
concepts), and an animated `<Diagram>` mode (flow pulses along arrows). Document them in `src/CLAUDE.md` and the
`AUTHORING.md` component guide.

## Task 3: Section tree restructure
Delete every `intro.md` under `docs/computer-science/` (21 files), convert their folders to generated-index
categories, carry any non-roadmap content into the right page, fix the navbar link and every inbound link.
Review the folder order and grouping (`overview` placement, `protocols` vs `computer-networks`, `bit-manipulation`
as data representation, `databases`) and fix what is wrong. Output also a split list: topics that need subfolders,
consumed by Tasks 4+.

## Task 4..N: per-topic rewrites
One task per topic folder, in this order: overview, bit-manipulation, cpu-architecture, memory-hierarchy, storage,
buses-and-io, operating-systems, assembly, computer-networks, protocols, databases, then the algorithms subfolders
(complexity, data-structures, sorting, searching, strings-and-text, graph-algorithms, math-and-number-theory,
problem-solving-patterns). Each task rewrites every page of its folder to the teaching shape, applies the split list
from Task 3, and uses the Task 2 components where they make a concept clearer. One page per commit.

## Carried-over blockers

- `npm run check:algo` fails on three pages Task 3 renamed from roadmap intros: `algorithms/data-structures/choosing-a-data-structure.md`,
  `algorithms/problem-solving-patterns/recognising-a-pattern.md`, `algorithms/searching/the-cost-of-searching.md` (under 150 lines), plus the
  pre-existing `algorithms/data-structures/balanced-trees.md` (over 340). The rewrite task for each folder must bring these inside the gate;
  the branch does not merge while `check:algo` fails.
- Splits in `split-list.md` marked "optional" are done only if each resulting page is a complete page within the section's gates.
