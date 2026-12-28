# Codex fixtures

Two briefs the Codex tests of `tests/codex-target.test.mjs` feed to `size-task` on a project installed with
`unpack --tool codex` (REQ-2074): `fix-brief.md` reads FIX (exit 4), `additive-brief.md` reads ADDITIVE (exit 1). The
hand-back fixture is built in a temporary git repository by the test itself.
