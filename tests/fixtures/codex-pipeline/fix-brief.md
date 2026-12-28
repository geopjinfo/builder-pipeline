Human: none
Size hint: none

An external review returned two findings. Each one was reproduced against a running instance.

**Finding 1: a read-only key can rename a note.** A viewer renamed a note through `renameNote`. Expected: a viewer is refused with 403.

**Finding 2: the transfer list repeats a row.** Page two of `listTransfers` repeats the last row of page one when two rows share a timestamp. Expected: no row appears twice; the tiebreak is `rowId`.
