# Operational Scripts Guide

This directory contains essential build, seeding, and maintenance scripts for the application.

## Safety Guidelines

- **Dry-Run by Default**: Reconciliation scripts default to a read-only dry-run. Pass `--apply` to persist database writes.
- **Production Execution**: Always preview dry-run output against staging or development before running mutations in production.

## Script Catalog

| Script | Purpose | Usage / Flags |
|---|---|---|
| `patch-prisma-decimal-types.js` | Rewrites generated Prisma `Decimal` type aliases to `number` to match runtime hydration in `src/lib/prisma.ts` | Runs automatically via `postinstall`, `db:generate`, and `build`. |
| `seed-pricing-plans.ts` | Idempotently upserts SaaS subscription tiers (`free`, `starter`, `growth`, `pro`, etc.) | `npx tsx scripts/seed-pricing-plans.ts` |
| `seed-demo-account.ts` | Creates or refreshes sandboxed demo workspace data | `npx tsx scripts/seed-demo-account.ts` |
| `recalculate-all-party-balances.ts` | Recomputes chronological running balances across all customer and vendor transactions | `npx tsx scripts/recalculate-all-party-balances.ts` |
| `reconcile-overpayments.ts` | Detects unallocated overpayment remainders and syncs invoice payment statuses | Dry-run by default; pass `--apply` to persist. |
