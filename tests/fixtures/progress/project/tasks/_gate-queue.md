# Gate queue — modules built lite, waiting for their gate batch

## Record

<!-- gate-queue:data start -->
```json
{ "version": 1, "cap": 4, "batch": { "id": null, "checks": {} }, "modules": [
  { "key": "search", "status": "BUILT-UNGATED", "base": "aaaaaaaa", "tip": "bbbbbbbb", "phases": { "1": { "status": "DONE", "sha": "bbbbbbbb" }, "2": { "status": "DONE", "sha": "bbbbbbbb" }, "3": { "status": "DONE", "sha": "bbbbbbbb" }, "3a": { "status": "DONE", "sha": "bbbbbbbb" }, "4": { "status": "OWED" }, "5": { "status": "OWED" }, "6": { "status": "OWED" }, "7": { "status": "OWED" } } },
  { "key": "catalog", "status": "GATED", "base": "cccccccc", "tip": "dddddddd", "phases": {} }
] }
```
<!-- gate-queue:data end -->
