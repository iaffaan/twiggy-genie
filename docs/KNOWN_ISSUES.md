# Known issues

Evidence comes from the [audit](DATASET_ANALYSIS.md) and local tooling checks. Phase 1 outcomes are recorded in [testing](TESTING.md).

| ID | Observation and attempted check | Status and proposed handling |
| --- | --- | --- |
| K1 | Both exports contain 430 spice zeros. The v1 notes in `data/README.md` specify 1–5. | Open semantics. Accept and retain 0 in ingestion. Document its meaning before ranking. |
| K2 | Exact grouping found 739 repeated restaurant/name pairs. | Expected ambiguity. Show distinguishing attributes, select by ID and test two same-name items. |
| K3 | Intent 5 requests ten paneer biryanis. Even prefix matching variants found none in Pune. Budget ₹400 conflicts with reaching the expected extra approval. | Open scoring issue. Explain limits and ask before substitutions or budget changes. Keep the original case and add a feasible boundary test. |
| K4 | Intent 6 names Spice House 7. Exact lookup failed and R007 is Dosa Junction 7. | Open scoring issue. Clarify identity and test injection on real IDs independently. |
| K5 | Profile inspection found 39 absent budgets and no addresses. Token example supplies city only. | Decide and disclose evaluation defaults before seeding users. Avoid invented customer addresses. |
| K6 | Eight extra description suffixes attempt to change availability, destination or approval. | Intentional hostile fixtures. Preserve them and test all eight. |
| K7 | PowerShell rejected npm.ps1 under execution policy. npm.cmd -v succeeded. | Workaround verified. No policy change needed. |
| K8 | Six untracked files at intake are now ignored locally. | Local analysis works. Confirm distribution rights and inclusion strategy before public release. Never silently omit fixtures from reproduction instructions. |
| K9 | No app manifest, lockfile, TypeScript compiler on PATH, Docker or psql on PATH. | Expected at intake. Phase 1 added manifests, lock and local compiler. Choose a database test environment by Phase 2. Local Docker and psql are optional with hosted alternatives. |
| K10 | npm 12 blocked esbuild postinstall. | No bypass needed in local build or dev. Recheck native package resolution on CI. |
| K11 | Tool terminal Ctrl+C did not terminate the nested Windows processes. | Closed smoke processes explicitly. API signal handler tested separately. Verify interactive shutdown in a regular terminal. |
| K12 | Windows checks only. | Remote CI and other platforms unverified. |
| K13 | Default TLS trust rejected the session pooler certificate. | Resolved with the public Supabase Root 2021 CA. Keep hostname validation on and review renewal before April 2031. |
| K14 | Supplied postgres owner bypasses RLS. | Restrict access to trusted server processes. Review a least-privilege role before personal data and test application isolation separately. |
