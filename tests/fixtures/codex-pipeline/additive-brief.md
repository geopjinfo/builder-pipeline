Human: none
Size hint: none

Add a new public route `GET /reports/monthly` to the reports module. It reads the ledger module's closed periods and
needs a new permission key `reports:read`. Write a new migration for the `report_runs` table that records each run.
