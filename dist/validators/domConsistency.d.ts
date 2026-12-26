import type { DomConsistencyCheckResult } from '../types.js';
/** Bounded static HTML body-text extraction; does not attest actual browser visibility. */
export declare function extractTextFromHtml(html: string): string;
/**
 * Normalizes text for comparison (lowercase, trimmed, collapsed whitespace, punctuation simplified)
 */
export declare function normalizeText(text: string): string;
/** Extract exact, currency-qualified amount evidence or explicit standalone free text. */
export declare function extractPrices(text: string): string[];
/**
 * Checks JSON-LD against bounded non-hidden static HTML text; not computed browser visibility
 */
export declare function verifyDomConsistency(jsonLd: any, html: string): DomConsistencyCheckResult;
//# sourceMappingURL=domConsistency.d.ts.map