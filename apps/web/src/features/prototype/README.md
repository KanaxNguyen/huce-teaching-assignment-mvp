# HUCE Timetable — connected workspace

`/prototype` now runs the complete local workflow against the existing FastAPI backend and a persistent database. The original visual-only demo remains available at `/prototype/demo`. The original operational interface at `/` is preserved.

## Start both services

From the repository root:

```sh
.venv/bin/python scripts/start-connected.py
```

Open http://127.0.0.1:3100/prototype. The launcher configures the same-origin BFF in process memory and uses `storage/workspace/workspace.sqlite`, uploads and exports in the same isolated directory. It does not overwrite `.env.local` or use the original databases. Ctrl+C stops both services. The database persists between launches.

For a local optimized build:

```sh
cd apps/web
pnpm build
cd ../..
.venv/bin/python scripts/start-connected.py --production
```

## Complete workflow

1. Create a semester with department, responsible person and dates.
2. Upload official schedule and preference workbooks. Inspect the preview before explicitly activating each source. Review source issues and output-template mappings.
3. Create or import lecturers, edit profiles and participation limits, and confirm course capabilities.
4. Review imported preferences, resolve aliases, confirm/reject, and apply confirmed drafts. Manual preferences remain drafts until approved.
5. Inspect precheck results and merge candidates; run CP-SAT or assign classes manually. Server candidate analysis reports actual eligibility. Bulk changes are atomic. Lock approved assignments or explicitly unlock before changing them. Existing resolution scenarios support reviewed exceptions.
6. Export detailed or matrix Excel, as draft or final. Server checks govern final exports.

The weekly calendar includes every meeting, active weeks and all 16 periods present in actual HUCE data. HUCE day numbers 2–8 map to Monday–Sunday. Dragging or changing a drawer field creates an audited adjustment request with named actor and reason. The server checks classroom/cohort/lecturer constraints before committing.

## Reliability

- Client errors never fall back to demo records.
- Saved assignments, locks and calendar changes survive reload/restart.
- Source revision and plan ID reject stale writes; an early database row write serializes concurrent decisions on SQLite and PostgreSQL.
- A failed bulk edit or invalid move leaves every affected record unchanged.
- Moves carry the complete current plan forward without resurrecting imported assignments that the solver left unassigned.
- Solver objective hierarchy and weights are unchanged. Individual meetings of confirmed merged groups cannot be moved independently.
- Light/dark mode, keyboard navigation, Cmd/Ctrl+K, Alt+arrow movement proposals, modal focus management and reduced motion remain supported.
- The 390px calendar uses a day agenda. Tables scroll within their own container.

## Verify

```sh
.venv/bin/python scripts/create-connected-fixtures.py
.venv/bin/python scripts/verify-connected-flow.py --allow-local-test-data
```

The verifier refuses remote hosts, creates a new explicitly named test semester, exercises the real BFF → API → database → exporter path, writes `output/connected-e2e/report.json`, and validates both Excel workbooks with openpyxl.

Backend tests: `apps/api/tests/test_connected_workspace.py`. Frontend tests: `prototype-domain.test.ts`, `prototype-timetable.test.tsx`, `connected-workspace.test.tsx`.

## Scope

This is a local operational workspace. Multi-user authentication/role enforcement and production deployment are not enabled. Responsible-person fields are audit annotations, not an authenticated identity. Test semesters are clearly labeled and contain fictional data. Original Excel inputs and databases remain untouched.
