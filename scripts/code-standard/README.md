# Checks for the code standard

They enforce the parts of `docs/AI_CODE_STANDARD.md` that ESLint cannot. The source is the TaskPlanner repository; other repositories hold a copy of this folder and change only their `code-standard.json`.

| Script | Fails on |
| --- | --- |
| `check-comments.cjs` | a comment in production code, except machine directives and `WHY:` notes |
| `check-call-shape.cjs` | a nano-function, or a call chain deeper than 5 in one file |
| `check-guides.cjs` | an agent guide that names a missing path or link, or `AGENTS.md` and `CLAUDE.md` that differ |

`code-standard.json`, in the root of the repository:

| Key | Holds |
| --- | --- |
| `roots` | folders with production code; `*` stands for one folder level. Tests, `dist` and `node_modules` inside them are left out |
| `ignore` | files and folders to leave out, such as generated code; it may name a folder that a `*` selected |
| `namedHandlers` | functions a host requires by name, so they may be short |
| `exemptReturnTypes` | return types whose functions may be short, such as `CSSProperties` where the repository wants named style builders |
| `callDepthExceptions` | file → its current depth, above 5; it may only shrink |
| `typescript` | the package to parse with, when `typescript` itself has no compiler API |
| `guides.files`, `guides.folders` | the guides to check, and the top folders that make a word in backticks a path |
| `guides.untracked`, `guides.notPaths` | paths that a clean checkout does not have, and words that only look like paths |

`check-comments.cjs --update-baseline` and `check-call-shape.cjs --update-baseline` write `code-standard-baseline.json`: the old findings per file. The first run freezes them, later runs only lower the numbers.
