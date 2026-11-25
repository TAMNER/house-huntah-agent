# T001 — Scaffolding & machine-readable config

**Status:** done (2026-07-31) · **Depends on:** —

## Goal

Turn SPEC.md's rules and tenant pack into files the pipeline can read, and give
the repo its working structure.

## Scope

- `data/` directory (empty, with `.gitkeep`)
- `config/rules.json` — machine-readable encoding of SPEC §4:
  - Hard rules H1–H5 with their exact thresholds (availability window
    2026-08-15..2026-09-30, open-plan ≥ 25 m², dining 3.4 × 2.4 m,
    A-road/red-route reject, 1-bath-no-WC reject) plus the beds=4 /
    £3,000–£4,500 backstop
  - Soft scoring weights: property-type ladder (purpose-built = mild negative),
    garden/terrace, excess reception, basement reception, B-road negative,
    extra bathrooms
  - The missing-evidence policy flag (`flag_dont_reject`)
- `config/profile.json` — tenant pack from SPEC §2 + the signed-off enquiry
  blurb from SPEC §7 as a template with `{address}` / `{standout}` slots
- `README.md` — one paragraph: what this repo is, pointer to SPEC.md and tickets
- `.gitignore` — scratch/temp patterns

## Acceptance

- [x] Both configs parse (checked via node script, 2026-07-31)
- [x] Every threshold in rules.json traces to a SPEC §4 line — soft-scoring
      numbers are marked as initial encodings pending T008 calibration
- [x] Enquiry template with empty slots renders SPEC §7 verbatim
      (string-equality check against the §7 text); tailored render demonstrated
- [x] Committed

## Out of scope

Any pipeline logic. This ticket is data only.
