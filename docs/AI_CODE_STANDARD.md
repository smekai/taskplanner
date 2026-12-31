# Code an agent can read

An agent gets the code wrong for three reasons: an instruction that is not true, a missing check that would have caught the mistake, and a type that lets a false value through. This standard is written against those three. It does not name a product, a folder layout, or a host.

A repository that adopts it keeps its own paths, public API and host rules in its own guide or skill. The shared rules live here, once.

The source of this file and of `scripts/code-standard/` is the [TaskPlanner repository](https://github.com/smekai/taskplanner). Other repositories hold copies: change the source first, then copy both. What differs per repository goes into `code-standard.json`.

## Instructions

The first files an agent reads are the instructions. A path that does not exist, a command that does not run, or two guides that disagree is a defect, not a documentation nit.

- Every path named in an agent guide exists.
- The guides that describe the same commands and limits say the same thing.
- A check fails the build when a guide names a missing path or when the shared headers drift.
- Before calling a change done, the agent runs the repository's check command: types, lint and tests. A build that rewrites committed files is not part of that check.

## Tests

Tests are the specification the compiler and the runner both check.

- Test sources are included in the typecheck. A test that would not compile is not a passing test.
- One action per test. The name states the behavioural rule, and the reason when the reason is not obvious.
- A test that goes through stored state marks Arrange, Act and Assert. A short test of a pure function does not need those banners.
- No `if`, loop or `try` in a test body. Tables and polling live in a helper.
- Fixtures are generators that fill fields, not factories that branch on flags.
- A guard a test claims to cover is mutation-checked: break the guard, and that test goes red.

## Types

- Strict checking is on, including indexed access. An index read is narrowed, not asserted.
- Optional properties are exact: a missing key and a key set to `undefined` are different, and a writer omits the key.
- Untrusted input is parsed once at the boundary into a typed value. Code past the boundary does not walk a raw record and does not cast it.
- A caught value is `unknown`. One helper turns it into a message. `(error as Error).message` is not that helper.
- `as` is not used to silence the compiler in domain code. UI code that talks to the DOM may assert a narrowed element.
- Typed lint rejects a floating promise, an unnecessary condition, a non-exhaustive switch, and a throw of a non-error.

## Functions and call chains

A function is extracted when its name lets the reader skip the body.

- A non-exported function whose body is 1 to 3 lines and that is called once or twice is inlined at the call site. From three uses it may stay, and it may move to its own module.
- Exceptions: the function is passed as a value, it is recursive, it is a type predicate whose narrowing would be lost, or a host validator requires a named handler.
- If the name carried the meaning, that meaning stays as a local constant, not as a comment.
- A call chain inside one file is at most 5 deep. A file that honestly cannot meet that after inlining gets a named exception holding its current depth, and that number may only shrink.
- A chain that crosses files is a recommendation of 10, reported as a warning. Each layer boundary is a name the reader does not have to open, so the cross-file limit is not an error.
- A long function is shortened before it is split: drop a `try` that decides nothing, drop unused branches, and wrap a repeated concern in one function. Decorators are not the tool for that in code made of free functions.
- Block nesting stays at most 3, so a three-line body is not forced out into its own function. A function stays within 50 lines, complexity 10, and 4 parameters. In a `.tsx` file the length limit is 150, because markup is long by nature. Split by meaning, not by count.

## Adopting it in existing code

The rules are errors from the first day, for new code. Old findings are frozen, not ignored.

- ESLint findings go to `eslint-suppressions.json` (`eslint --suppress-all`), comments and nano-functions to `code-standard-baseline.json` (`--update-baseline`). Both hold a count per file, and a count may only shrink: a new finding fails, and so does a count that is higher than what is left.
- A changed function leaves the list. Code that is not being changed may stay on it.
- A repository may keep a decision of its own that differs from a rule here. It writes the exception and the reason in its guide, and that guide wins.

## Checks and thresholds

| Check | Threshold | Failure |
| --- | --- | --- |
| Guide paths, links and shared rules | every named path and link target exists; `AGENTS.md` and `CLAUDE.md` say the same | error |
| Typecheck | production and tests | error |
| Function length | 50 lines, 150 in `.tsx` | error |
| Complexity | 10 | error |
| Block depth | 3 | error |
| Parameters | 4 | error |
| Nano-function | non-exported, 1–3 lines, called once or twice | error |
| Call chain in one file | 5, or the file's named exception | error |
| Call chain across files | 10 | warning |
| Comments in production code | none, except a justified local note | error |

A new check is probed with a throwaway file that holds the form it claims to catch and one clean form. The check fires on the first and stays quiet on the second. A tree that already lints clean does not prove the check works.
