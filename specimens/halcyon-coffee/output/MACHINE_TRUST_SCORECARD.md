# Machine Trust & Dual-Audience Audit Scorecard

> **Entity:** Halcyon Coffee Roasters
> **Audit Score:** **94 / 100** (Grade: **A**)
> **Generated:** 2026-08-23T16:00:00.000Z
> **Engine:** `@nymrel/machine-trust` v1.0.0

## Summary

| Status | Count | Benchmark Target |
| :--- | :--- | :--- |
| Passed | **5** | Total |
| Warnings | **1** | 0 |
| Failed | **0** | 0 |

## Audit Breakdown

| Category | Check | Status | Score | Findings & Verification |
| :--- | :--- | :---: | :---: | :--- |
| **ENTITY_GRAPH** | Schema.org JSON-LD Syntactic Integrity | PASS | 100/100 | Valid Schema.org graph generated with @context and @graph. |
| **ENTITY_GRAPH** | Explicit Entity Relationship Validation | PASS | 100/100 | No corporate parent declared; the organization stands alone and no lineage is asserted. |
| **LLMS_TXT** | LLMs.txt Token Budget & Sectioning | PASS | 100/100 | Structured /llms.txt within budget (61/1000 estimated tokens). |
| **ROBOTS_TXT** | Declared AI Search Crawler Policy | PASS | 100/100 | Generated rules declare access for OAI-SearchBot, PerplexityBot, and ClaudeBot; actual crawling and indexing are not measured. |
| **ANSWER_FIRST** | Answer-First 40-60 Word Length | WARN | 60/100 | Answer-first text is too brief (19 words). Recommended range: 40-60 words for optimal AI crawler retrieval. |
| **DOM_CONSISTENCY** | Structured Data vs Static HTML Text Evidence | PASS | 100/100 | Checked JSON-LD fields match bounded non-hidden HTML source text; rendered visibility not measured; offer-price association not established. |

## Dual-Audience Compliance Doctrine

1. **Truthful Entity Graph:** Schema.org `@graph` built from explicit configuration only; declared relationships are validated, and no lineage is implied or invented.
2. **Machine Index Artifacts:** Generated `/llms.txt` and `/llms-full.txt` files are checked against the configured token budget.
3. **Declared Crawler Policy:** Generated `robots.txt` rules are inspected; crawler behavior and indexing are outside this audit.
4. **Answer-First Length:** Supplied summaries are checked against the configured word-count range.
5. **Static HTML Text Evidence:** Structured data is compared with bounded, non-hidden source text when HTML is supplied. Computed browser visibility, live rendering, and price-to-offer association are not measured.
