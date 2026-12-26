// This is a conservative *static HTML text* check, not a browser render.
// Exclude inert/explicitly hidden source and never infer computed CSS or JS.
const INERT = new Set(['head', 'title', 'script', 'style', 'template', 'noscript',
    'textarea', 'iframe', 'object', 'canvas', 'video', 'audio', 'svg']);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'iframe', 'noscript']);
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr']);
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'div', 'dl', 'dt',
    'dd', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3',
    'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre',
    'section', 'table', 'tbody', 'td', 'th', 'tr', 'ul', 'br']);
function decodeEntities(text) {
    const entities = {
        amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
        dollar: '$', euro: '€', pound: '£', yen: '¥',
    };
    return text.replace(/&(?:#(x[0-9a-f]+|\d+)|([a-z]+));/gi, (whole, number, name) => {
        if (number) {
            const cp = /^x/i.test(number) ? Number.parseInt(number.slice(1), 16) : Number(number);
            return Number.isInteger(cp) && cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)
                ? String.fromCodePoint(cp) : whole;
        }
        return entities[name.toLowerCase()] ?? whole;
    });
}
function hiddenAttributes(source, name) {
    const tagStart = source.match(/^<\s*[a-z][\w:-]*/i)?.[0].length ?? 1;
    const attrs = new Map();
    const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g;
    for (const m of source.slice(tagStart, -1).matchAll(re)) {
        const key = m[1].toLowerCase();
        // The first duplicate HTML attribute wins.
        if (!attrs.has(key))
            attrs.set(key, decodeEntities(m[2] ?? m[3] ?? m[4] ?? ''));
    }
    const style = (attrs.get('style') ?? '').replace(/\/\*[\s\S]*?\*\//g, '').toLowerCase();
    const explicitHiddenStyle = /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|content-visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?)\s*(?:!\s*important)?\s*(?:;|$)/.test(style);
    return attrs.has('hidden') || attrs.has('inert') || attrs.get('aria-hidden')?.toLowerCase() === 'true'
        || explicitHiddenStyle || ((name === 'details' || name === 'dialog') && !attrs.has('open'));
}
/** Extract text blocks without treating attributes, metadata or hidden subtrees as evidence. */
function htmlTextBlocks(html) {
    const blocks = [];
    const stack = [];
    let current = '';
    let pos = 0;
    const flush = () => {
        const line = decodeEntities(current).replace(/\s+/g, ' ').trim();
        if (line)
            blocks.push(line);
        current = '';
    };
    const excluded = () => stack[stack.length - 1]?.excluded === true;
    // Quoted attributes may contain ">" or "<". Comments are never evidence.
    const tokens = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\/?[a-z][\w:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
    for (let token = tokens.exec(html); token; token = tokens.exec(html)) {
        if (!excluded())
            current += html.slice(pos, token.index);
        const tag = token[0];
        pos = tokens.lastIndex;
        const name = tag.match(/^<\/?([a-z][\w:-]*)/i)?.[1].toLowerCase();
        if (!name) {
            if (!excluded())
                current += ' ';
            continue;
        }
        if (BLOCK.has(name))
            flush();
        if (tag.startsWith('</')) {
            for (let i = stack.length - 1; i >= 0; i--) {
                if (stack[i].name === name) {
                    // Malformed markup inside a hidden subtree cannot close an outer
                    // visible ancestor and accidentally expose the remaining hidden text.
                    if (!excluded() || stack[i].excluded)
                        stack.length = i;
                    break;
                }
            }
            if (!excluded())
                current += ' ';
            continue;
        }
        if (RAW_TEXT.has(name)) {
            // HTML raw-text closes at its explicit end tag; markup inside scripts
            // cannot create visible evidence or unwind a hidden parent.
            const close = new RegExp('</' + name + '\\s*>', 'gi');
            close.lastIndex = pos;
            const end = close.exec(html);
            pos = end ? close.lastIndex : html.length;
            tokens.lastIndex = pos;
            if (!excluded())
                current += ' ';
            continue;
        }
        const hide = excluded() || INERT.has(name) || hiddenAttributes(tag, name);
        if (!VOID.has(name))
            stack.push({ name, excluded: hide });
        if (!hide)
            current += ' ';
    }
    if (!excluded())
        current += html.slice(pos);
    flush();
    return blocks;
}
/** Bounded static HTML body-text extraction; does not attest actual browser visibility. */
export function extractTextFromHtml(html) {
    return htmlTextBlocks(html).join(' ');
}
/**
 * Normalizes text for comparison (lowercase, trimmed, collapsed whitespace, punctuation simplified)
 */
export function normalizeText(text) {
    if (!text)
        return '';
    return text
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/[^\p{L}\p{N}\s$€£¥._-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}
const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));
const DOLLAR_CURRENCIES = new Set(['USD', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD']);
const SYMBOL_CURRENCY = {
    'US$': 'USD', 'CA$': 'CAD', 'C$': 'CAD', 'AU$': 'AUD', 'A$': 'AUD',
    'NZ$': 'NZD', 'HK$': 'HKD', 'S$': 'SGD', '€': 'EUR', '£': 'GBP',
};
const MARKER = '(?:US\\$|CA\\$|AU\\$|NZ\\$|HK\\$|C\\$|A\\$|S\\$|[A-Z]{3}|[$€£¥])';
// Parenthesized ISO annotations are explicit evidence (e.g. $49 (CAD)),
// but wrapping the amount itself is accounting-ambiguous and never admitted.
const CURRENCY_ANNOTATION = '(?:\\(\\s*[A-Z]{3}\\s*\\)|' + MARKER + ')';
const markerBefore = new RegExp('(?:\\(\\s*([A-Z]{3})\\s*\\)|(' + MARKER + '))\\s*$', 'u');
const markerAfter = new RegExp('^\\s*(?:\\(\\s*([A-Z]{3})\\s*\\)|(' + MARKER + '))', 'u');
const rangeConnector = '(?:[-–—−]|\\b[Tt][Oo]\\b)';
const rangeAfter = new RegExp('^\\s*' + rangeConnector + '\\s*(?:' + CURRENCY_ANNOTATION + '\\s*)*\\d', 'u');
const rangeBefore = new RegExp('\\d+(?:[.,]\\d+)*(?:\\s*' + CURRENCY_ANNOTATION + ')*\\s*' + rangeConnector + '\\s*$', 'u');
const betweenBefore = new RegExp('\\bbetween\\s*(?:' + CURRENCY_ANNOTATION + '\\s*)*\\d+(?:[.,]\\d+)*(?:\\s*' + CURRENCY_ANNOTATION + ')*\\s+and\\s*$', 'iu');
const auxiliaryLabel = '(?:shipping|delivery|handling|deposit|tax(?:es)?|setup\\s+fee|installation\\s+fee|service\\s+fee|booking\\s+fee|down\\s+payment)';
const auxiliaryBefore = new RegExp('\\b' + auxiliaryLabel + '(?:\\s+(?:fee|cost|charge))?\\s*[:=]?\\s*$', 'iu');
const auxiliaryAfter = new RegExp('^\\s*\\(?\\s*(?:refundable\\s+|non-refundable\\s+)?' + auxiliaryLabel + '\\b', 'iu');
function amountKey(value, grouped = false) {
    if (value.length > 100)
        return null;
    const pattern = grouped ? /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/ : /^\d+(?:\.\d+)?$/;
    if (!pattern.test(value))
        return null;
    const [whole, fractional = ''] = value.replace(/,/g, '').split('.');
    const integer = whole.replace(/^0+(?=\d)/, '');
    const decimals = fractional.replace(/0+$/, '');
    return decimals ? integer + '.' + decimals : integer;
}
function currencyKey(markers) {
    if (!markers.length)
        return null;
    const specific = new Set(markers.filter((m) => m !== '$' && m !== '¥')
        .map((m) => SYMBOL_CURRENCY[m] ?? m));
    if (specific.size > 1 || [...specific].some((m) => !CURRENCIES.has(m)))
        return null;
    const currency = [...specific][0];
    if (markers.includes('$') && markers.includes('¥'))
        return null;
    // Legacy bare $ convention is USD only when no conflicting code/symbol exists.
    if (markers.includes('$'))
        return !currency || DOLLAR_CURRENCIES.has(currency) ? currency ?? 'USD' : null;
    // ¥ alone is ambiguous; an explicit JPY or CNY marker resolves it.
    if (markers.includes('¥'))
        return currency === 'JPY' || currency === 'CNY' ? currency : null;
    return currency ?? null;
}
function priceEvidence(block) {
    const evidence = [];
    const text = block.normalize('NFKC');
    // A bare "free shipping", trial, warranty, or unrelated date is not a zero offer.
    if (/^(?:(?:price|pricing|cost)\s*:\s*)?free(?:\s+of\s+charge)?[.!]?$/i.test(text.trim())) {
        evidence.push({ amount: '0', currency: null, label: 'free' });
    }
    for (const m of text.matchAll(/\d+(?:[.,]\d+)*/gu)) {
        const amount = amountKey(m[0], true);
        if (amount === null || m.index === undefined)
            continue;
        let left = m.index;
        let right = left + m[0].length;
        const markers = [];
        let ambiguousCurrency = false;
        while (left > 0) {
            const match = text.slice(0, left).match(markerBefore);
            if (!match || match.index === undefined)
                break;
            const marker = match[1] ?? match[2];
            if (!(marker === '$' || marker === '¥' || SYMBOL_CURRENCY[marker] || CURRENCIES.has(marker))) {
                if (match[1])
                    ambiguousCurrency = true;
                break;
            }
            markers.push(marker);
            left = match.index;
        }
        while (right < text.length) {
            const match = text.slice(right).match(markerAfter);
            if (!match)
                break;
            const marker = match[1] ?? match[2];
            if (!(marker === '$' || marker === '¥' || SYMBOL_CURRENCY[marker] || CURRENCIES.has(marker))) {
                if (match[1])
                    ambiguousCurrency = true;
                break;
            }
            markers.push(marker);
            right += match[0].length;
        }
        // Reject exact-looking substrings, negative/accounting amounts, numeric
        // range endpoints, and clearly labeled ancillary charges. Static text
        // still does not prove that an otherwise matching token belongs to this
        // particular product or offer; that requires separate rendered evidence.
        const before = text.slice(0, left);
        const after = text.slice(right);
        if (ambiguousCurrency ||
            /[\p{L}\p{N}.,]$/u.test(before) ||
            /[+\-−]\s*$/u.test(before) || rangeBefore.test(before) ||
            /\(\s*$/u.test(before) && /^\s*\)/u.test(after) ||
            /^[\p{L}\p{N}%+]|^[.,][.,\d]/u.test(after) || rangeAfter.test(after) ||
            /\b(?:between|from|starting\s+at)\s*$/iu.test(before) || betweenBefore.test(before) ||
            auxiliaryBefore.test(before) || auxiliaryAfter.test(after))
            continue;
        const currency = currencyKey(markers);
        if (currency)
            evidence.push({ amount, currency, label: text.slice(left, right).trim() });
    }
    return evidence;
}
/** Extract exact, currency-qualified amount evidence or explicit standalone free text. */
export function extractPrices(text) {
    return text.split(/\r?\n/).flatMap(priceEvidence).map((item) => item.label.toLowerCase());
}
const DESCRIPTION_STOP_WORDS = new Set([
    'and', 'are', 'for', 'from', 'into', 'that', 'the', 'this', 'with', 'your',
]);
function significantTerms(text) {
    const terms = normalizeText(text)
        .split(/\s+/)
        .map((term) => term.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
        .filter((term) => term.length >= 3 && !DESCRIPTION_STOP_WORDS.has(term));
    return new Set(terms);
}
/**
 * Checks JSON-LD against bounded non-hidden static HTML text; not computed browser visibility
 */
export function verifyDomConsistency(jsonLd, html) {
    const blocks = htmlTextBlocks(html);
    const visibleText = blocks.join(' ');
    const prices = blocks.flatMap(priceEvidence);
    const normalizedDom = normalizeText(visibleText);
    const checks = [];
    let passedScore = 0;
    let totalWeight = 0;
    const graph = Array.isArray(jsonLd['@graph']) ? jsonLd['@graph'] : [jsonLd];
    // 1. Check Organization Name
    const org = graph.find((item) => item['@type'] === 'Organization');
    if (org && org.name) {
        totalWeight += 20;
        const normalizedName = normalizeText(org.name);
        const found = normalizedDom.includes(normalizedName);
        if (found) {
            passedScore += 20;
            checks.push({
                field: 'Organization Name',
                jsonLdValue: org.name,
                domValue: `Found in non-hidden HTML source text`,
                status: 'PASS',
                message: `Organization name "${org.name}" is present in non-hidden HTML source text.`,
            });
        }
        else {
            checks.push({
                field: 'Organization Name',
                jsonLdValue: org.name,
                domValue: `Not found`,
                status: 'FAIL',
                message: `Organization name "${org.name}" in JSON-LD was not found in non-hidden HTML source text.`,
            });
        }
    }
    // 2. Check Product / SoftwareApplication Name
    const prod = graph.find((item) => item['@type'] === 'Product' || item['@type'] === 'SoftwareApplication');
    if (prod && prod.name) {
        totalWeight += 25;
        const normalizedProdName = normalizeText(prod.name);
        const found = normalizedDom.includes(normalizedProdName);
        if (found) {
            passedScore += 25;
            checks.push({
                field: 'Product / Software Name',
                jsonLdValue: prod.name,
                domValue: `Found in non-hidden HTML source text`,
                status: 'PASS',
                message: `Product name "${prod.name}" matches non-hidden HTML source content.`,
            });
        }
        else {
            checks.push({
                field: 'Product / Software Name',
                jsonLdValue: prod.name,
                domValue: `Not found`,
                status: 'FAIL',
                message: `Product name "${prod.name}" in JSON-LD was not found in non-hidden HTML source text.`,
            });
        }
    }
    // 3. Check Pricing & Offers
    if (prod && prod.offers) {
        const offers = Array.isArray(prod.offers) ? prod.offers : [prod.offers];
        for (let i = 0; i < offers.length; i++) {
            const offer = offers[i];
            if (offer.price !== undefined) {
                totalWeight += 25;
                const priceStr = String(offer.price).trim();
                const currency = typeof offer.priceCurrency === 'string' ? offer.priceCurrency.toUpperCase() : '';
                const expected = priceStr.toLowerCase() === 'free' ? '0' : amountKey(priceStr);
                const match = expected !== null && CURRENCIES.has(currency) && prices.some((item) => item.amount === expected && (item.currency === currency || (expected === '0' && item.currency === null)));
                if (match) {
                    passedScore += 25;
                    checks.push({
                        field: `Offer Price [${i}]`,
                        jsonLdValue: `${currency} ${priceStr}`,
                        domValue: `Matching static HTML price text verified`,
                        status: 'PASS',
                        message: `Offer price ${currency} ${priceStr} matches bounded, non-hidden HTML source price text; offer association and browser-rendered visibility are not measured.`,
                    });
                }
                else {
                    checks.push({
                        field: `Offer Price [${i}]`,
                        jsonLdValue: `${currency} ${priceStr}`,
                        domValue: `Static HTML prices: ${prices.slice(0, 5).map((item) => item.label).join(', ') || 'none'}`,
                        status: 'FAIL',
                        message: `Offer price "${currency} ${priceStr}" in JSON-LD is missing or mismatched in bounded non-hidden HTML source price evidence.`,
                    });
                }
            }
        }
    }
    // 4. Check Description Substring / Key Entities
    if (prod && prod.description) {
        totalWeight += 15;
        const descriptionTerms = significantTerms(prod.description);
        const domTerms = significantTerms(visibleText);
        const matchingTerms = [...descriptionTerms].filter((term) => domTerms.has(term));
        const overlap = descriptionTerms.size > 0
            ? matchingTerms.length / descriptionTerms.size
            : 0;
        const minimumMatches = Math.min(3, descriptionTerms.size);
        const hasMeaningfulOverlap = descriptionTerms.size > 0 &&
            matchingTerms.length >= minimumMatches &&
            overlap >= 0.6;
        if (hasMeaningfulOverlap) {
            passedScore += 15;
            checks.push({
                field: 'Description Consistency',
                jsonLdValue: `${prod.description.slice(0, 60)}...`,
                domValue: `${matchingTerms.length}/${descriptionTerms.size} significant terms found`,
                status: 'PASS',
                message: `Product description has ${Math.round(overlap * 100)}% significant-term overlap with non-hidden HTML source text.`,
            });
        }
        else {
            checks.push({
                field: 'Description Consistency',
                jsonLdValue: `${prod.description.slice(0, 60)}...`,
                domValue: `${matchingTerms.length}/${descriptionTerms.size} significant terms found`,
                status: 'WARN',
                message: 'Product description has insufficient direct overlap with non-hidden HTML source text.',
            });
        }
    }
    // 5. Check FAQ consistency if present
    const faqPage = graph.find((item) => item['@type'] === 'FAQPage');
    if (faqPage && Array.isArray(faqPage.mainEntity) && faqPage.mainEntity.length > 0) {
        totalWeight += 15;
        let matchingFaqs = 0;
        for (const faq of faqPage.mainEntity) {
            const q = normalizeText(faq.name || '');
            if (q && normalizedDom.includes(q.slice(0, 30))) {
                matchingFaqs++;
            }
        }
        if (matchingFaqs > 0) {
            passedScore += 15;
            checks.push({
                field: 'FAQ Consistency',
                jsonLdValue: `${faqPage.mainEntity.length} questions in JSON-LD`,
                domValue: `${matchingFaqs} questions found in DOM`,
                status: 'PASS',
                message: `FAQ questions in structured data are present in non-hidden HTML source text.`,
            });
        }
        else {
            checks.push({
                field: 'FAQ Consistency',
                jsonLdValue: `${faqPage.mainEntity.length} questions in JSON-LD`,
                domValue: `0 matching questions`,
                status: 'WARN',
                message: `FAQ structured data is present but questions were not detected in non-hidden HTML source text.`,
            });
        }
    }
    const score = totalWeight > 0 ? Math.round((passedScore / totalWeight) * 100) : 0;
    const consistent = !checks.some((c) => c.status === 'FAIL');
    return {
        consistent,
        score,
        checks,
    };
}
//# sourceMappingURL=domConsistency.js.map