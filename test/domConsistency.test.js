import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  extractTextFromHtml,
  normalizeText,
  extractPrices,
  verifyDomConsistency,
} from '../dist/validators/domConsistency.js';

describe('DOM Consistency & Parity Validator', () => {
  const jsonLdGraph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'Nymrel',
        url: 'https://nymrel.com',
      },
      {
        '@type': 'Product',
        name: 'Autonomous Agent Kit',
        description: 'High-performance Dual-Audience agent orchestration toolkit.',
        offers: {
          '@type': 'Offer',
          price: '49.00',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
      },
    ],
  };

  test('extracts clean text from HTML, removing script and style tags', () => {
    const html = `
      <html>
        <head>
          <style>body { color: red; }</style>
          <script>console.log("ignore");</script>
        </head>
        <body>
          <h1>Autonomous Agent Kit</h1>
          <p>Price: $49.00 USD</p>
        </body>
      </html>
    `;

    const text = extractTextFromHtml(html);
    assert.ok(!text.includes('console.log'));
    assert.ok(!text.includes('color: red'));
    assert.ok(text.includes('Autonomous Agent Kit'));
    assert.ok(text.includes('$49.00 USD'));
  });

  test('passes validation when DOM matches JSON-LD pricing and entity names', () => {
    const validHtml = `
      <!DOCTYPE html>
      <html>
        <body>
          <header>
            <span>Nymrel</span>
            <h1>Autonomous Agent Kit</h1>
          </header>
          <main>
            <p>High-performance Dual-Audience agent orchestration toolkit.</p>
            <div class="pricing">
              <span class="price">$49.00</span>
              <span class="stock">In Stock</span>
            </div>
          </main>
        </body>
      </html>
    `;

    const result = verifyDomConsistency(jsonLdGraph, validHtml);
    assert.strictEqual(result.consistent, true);
    assert.ok(result.score >= 90);
    assert.ok(!result.checks.some((c) => c.status === 'FAIL'));
  });

  test('fails validation when DOM price conflicts with JSON-LD offer', () => {
    const mismatchedHtml = `
      <!DOCTYPE html>
      <html>
        <body>
          <header>
            <span>Nymrel</span>
            <h1>Autonomous Agent Kit</h1>
          </header>
          <main>
            <p>High-performance Dual-Audience agent orchestration toolkit.</p>
            <div class="pricing">
              <span class="price">$99.00</span> <!-- Mismatched price -->
            </div>
          </main>
        </body>
      </html>
    `;

    const result = verifyDomConsistency(jsonLdGraph, mismatchedHtml);
    assert.strictEqual(result.consistent, false);
    const priceCheck = result.checks.find((c) => c.field.includes('Offer Price'));
    assert.ok(priceCheck);
    assert.strictEqual(priceCheck.status, 'FAIL');
  });

  test('does not treat an unrelated long page as description parity', () => {
    const unrelatedHtml = `
      <main>
        <span>Nymrel</span>
        <h1>Autonomous Agent Kit</h1>
        <p>$49.00</p>
        <p>${'Completely unrelated archival material about weather and gardening. '.repeat(12)}</p>
      </main>
    `;

    const result = verifyDomConsistency(jsonLdGraph, unrelatedHtml);
    const descriptionCheck = result.checks.find((check) => check.field === 'Description Consistency');
    assert.ok(descriptionCheck);
    assert.strictEqual(descriptionCheck.status, 'WARN');
    assert.ok(!descriptionCheck.domValue.includes('Dominant keywords'));
  });

  test('preserves Unicode letters and matches multilingual entity names', () => {
    const multilingualGraph = {
      '@graph': [
        { '@type': 'Organization', name: '東京会社' },
        { '@type': 'Product', name: 'مساعد ذكي' },
      ],
    };

    assert.strictEqual(normalizeText('東京会社'), '東京会社');
    assert.strictEqual(normalizeText('ＭＡＣＨＩＮＥ Trust'), 'machine trust');

    const result = verifyDomConsistency(
      multilingualGraph,
      '<main><p>東京会社</p><h1>مساعد ذكي</h1></main>'
    );

    assert.strictEqual(result.consistent, true);
    assert.ok(result.checks.every((check) => check.status === 'PASS'));
  });

  test('does not let empty ASCII normalization make unrelated multilingual names pass', () => {
    const multilingualGraph = {
      '@graph': [
        { '@type': 'Organization', name: '東京会社' },
        { '@type': 'Product', name: 'مساعد ذكي' },
      ],
    };

    const result = verifyDomConsistency(
      multilingualGraph,
      '<main><p>Completely unrelated rendered content.</p></main>'
    );

    assert.strictEqual(result.consistent, false);
    assert.strictEqual(result.score, 0);
    assert.deepStrictEqual(
      result.checks.map((check) => check.status),
      ['FAIL', 'FAIL']
    );
  });
});

describe('Bounded static offer-price evidence', () => {
  const product = (price, currency = 'USD') => ({
    '@graph': [{ '@type': 'Product', name: 'Fixture Product',
      offers: { price, priceCurrency: currency } }],
  });
  const body = (markup) => '<main><h1>Fixture Product</h1>' + markup + '</main>';
  const priceCheck = (price, markup, currency) => {
    const result = verifyDomConsistency(product(price, currency), markup);
    return { result, check: result.checks.find((c) => c.field.startsWith('Offer Price')) };
  };
  const bad = [
    ['wrong currency and substring', 49, body('<p>Price: EUR 149.00</p>')],
    ['template not rendered', 49, body('<template>Price $49.00</template><p>Price $99.00</p>')],
    ['head title not body', 49, '<html><head><title>Fixture Product at $49.00</title></head><body><h1>Fixture Product</h1><p>Price $99.00</p></body></html>'],
    ['boolean hidden subtree', 49, body('<p hidden>Price $49.00</p><p>Price $99.00</p>')],
    ['zero substring in unrelated year', 0, body('<p>Established 2026</p>')],
    ['same-currency amount substring', 49, body('<p>USD 149.00</p>')],
    ['same amount wrong currency', 49, body('<p>EUR 49.00</p>')],
    ['explicit conflicting codes', 49, body('<p>USD 49.00 EUR</p>')],
    ['explicit CAD dollar not USD', 49, body('<p>CAD $49.00</p>')],
    ['bare number not price evidence', 49, body('<p>49</p>')],
    ['fractional mismatch', 49, body('<p>$49.001</p>')],
    ['negative with space', 49, body('<p>-$49.00</p><p>- $49.00</p>')],
    ['range endpoint', 49, body('<p>USD 49 – USD 59</p>')],
    ['malformed grouping', 49, body('<p>USD 1,49.00</p>')],
    ['comment plus visible mismatch', 49, body('<!-- $49.00 --><p>$99.00</p>')],
    ['script JSON-LD not visible price', 49, body('<script type="application/ld+json">{"price":"$49.00"}</script><p>$99.00</p>')],
    ['hidden nested and quoted attributes', 49, body('<div hidden="false"><p title=">">USD <span>49.00</span></p></div><p>$99.00</p>')],
    ['inline display none', 49, body('<div style="display: none !important"><span>$49.00</span></div><p>$99.00</p>')],
    ['inline visibility hidden', 49, body('<p style="visibility: hidden">$49.00</p><p>$99.00</p>')],
    ['aria-hidden excluded conservatively', 49, body('<p aria-hidden="true">$49.00</p><p>$99.00</p>')],
    ['attribute text not evidence', 49, body('<p data-price="$49.00" title="USD 49.00">$99.00</p>')],
    ['free shipping not free offer', 0, body('<p>Free shipping</p><p>$49.00</p>')],
    ['free trial not free offer', 0, body('<p>Free trial</p><p>$49.00</p>')],
    ['separate blocks cannot assemble currency and amount', 49, body('<p>USD</p><p>49</p>')],
    ['malformed hidden markup cannot escape template', 49, '<main><h1>Fixture Product</h1><div><template></div><p>$49.00</p></template><p>$99.00</p></main>'],
    ['invalid structured amount prefix', '49junk', body('<p>$49.00</p>')],
    ['ambiguous yen symbol', 49, body('<p>¥49</p>'), 'JPY'],
  ];
  for (const [name, price, html, currency] of bad) test(name, () => {
    const {result,check} = priceCheck(price,html,currency);
    assert.strictEqual(check.status, 'FAIL');
    assert.strictEqual(result.consistent, false);
    assert.ok(result.score < 100);
  });
  const good = [
    ['explicit exact USD positive',49,body('<p>Price: $49.00 USD</p>')],
    ['legacy bare USD dollar positive','49.00',body('<p>$49.00</p>')],
    ['exact decimal normalized', '49.000', body('<p>USD 49</p>')],
    ['exact decimal grouping', '1499.25', body('<p>USD 1,499.25</p>')],
    ['currency suffix', 49, body('<p>49.00 EUR</p>'), 'EUR'],
    ['currency symbol', 49, body('<p>€49.00</p>'), 'EUR'],
    ['explicit Canadian dollar', 49, body('<p>CAD $49.00</p>'), 'CAD'],
    ['explicit yen currency', 49, body('<p>JPY ¥49</p>'), 'JPY'],
    ['explicit free', 0, body('<p>Free</p>')],
    ['explicit free label', '0.00', body('<p>Price: Free</p>')],
    ['explicit zero currency price', 0, body('<p>USD 0.00</p>')],
    ['split inline currency and amount, numeric entity', 49, body('<p>Price: <span>&#36;</span><strong>49.00</strong></p>')],
    ['visible quoted attribute false match avoided', 49, body('<p title="hidden > text">USD 49.00</p>')],
  ];
  for (const [name, price, html, currency] of good) test(name, () => {
    const {result,check} = priceCheck(price,html,currency);
    assert.strictEqual(check.status, 'PASS', JSON.stringify(check));
    assert.strictEqual(result.consistent, true);
    assert.strictEqual(result.score, 100);
  });
  test('missing structured currency does not default to USD', () => {
    const g=product(49); delete g['@graph'][0].offers.priceCurrency;
    const r=verifyDomConsistency(g,body('<p>$49.00</p>'));
    assert.strictEqual(r.checks.find(c=>c.field.startsWith('Offer Price')).status,'FAIL');
  });
  test('extractPrices excludes unrelated numbers and uses qualified tokens', () => {
    assert.deepStrictEqual(extractPrices('Established 2026\n$49.00\nEUR 149.00\nFree shipping\nPrice: Free'), ['$49.00','eur 149.00','free']);
  });
});

describe('Adversarial static price qualifiers', () => {
  const check = (text, price=49, currency='USD') => {
    const graph={'@graph':[{ '@type':'Product', name:'Fixture Product', offers:{price,priceCurrency:currency}}]};
    const result=verifyDomConsistency(graph,'<main><h1>Fixture Product</h1><p>'+text+'</p></main>');
    return result.checks.find(c=>c.field.startsWith('Offer Price'));
  };
  const rejected=[
    ['Unicode minus', '−$49',49,'USD'],
    ['Unicode minus separated', '− $49',49,'USD'],
    ['numeric character entity minus', '&#8722;$49',49,'USD'],
    ['accounting parentheses', '($49)',49,'USD'],
    ['accounting code parentheses', '(USD 49)',49,'USD'],
    ['nested accounting with currency annotation', '($49.00 (CAD))',49,'CAD'],
    ['parenthesized contradictory currency', '$49.00 (CAD)',49,'USD'],
    ['explicit contradictory currencies', 'USD $49 (CAD)',49,'USD'],
    ['unknown currency annotation', '$49 (XYZ)',49,'USD'],
    ['textual range low endpoint', '$49 to $99',49,'USD'],
    ['textual range high endpoint', '$49 to $99',99,'USD'],
    ['uppercase textual range', 'USD 49 TO USD 99',99,'USD'],
    ['between range low endpoint', 'between $49 and $99',49,'USD'],
    ['between range high endpoint', 'between $49 and $99',99,'USD'],
    ['starting amount unsupported', 'starting at $49',49,'USD'],
    ['shipping label before amount', 'Shipping: $49',49,'USD'],
    ['shipping label after amount', '$49 shipping',49,'USD'],
    ['deposit qualifier before amount', 'Refundable deposit: $49',49,'USD'],
    ['deposit qualifier after amount', '$49 refundable deposit',49,'USD'],
    ['deposit with wrong main price', 'Deposit: $49; Price: $99',49,'USD'],
  ];
  for(const [name,text,price,currency] of rejected) test(name,()=>assert.strictEqual(check(text,price,currency).status,'FAIL',text));
  const accepted=[
    ['$49.00 USD',49,'USD'],['$49 USD/month',49,'USD'],['US$49',49,'USD'],
    ['CAD $49',49,'CAD'],['$49.00 (CAD)',49,'CAD'],['(CAD) $49',49,'CAD'],
    ['Price: $49 (USD)',49,'USD'],['$49.00 – In stock',49,'USD'],
    ['Shipping: $99; Price: $49',49,'USD'],['Deposit $49; Price: $99',99,'USD'],
  ];
  for(const [text,price,currency] of accepted) test('valid '+text,()=>{
    const result=check(text,price,currency);assert.strictEqual(result.status,'PASS',text);
    assert.match(result.message,/association .*not measured/);
  });
  test('distinct qualified prices joined by and remain candidate evidence, not per-offer association',()=>{
    const graph={'@graph':[{ '@type':'Product', name:'Fixture Product',offers:[{price:49,priceCurrency:'USD'},{price:99,priceCurrency:'USD'}]}]};
    const result=verifyDomConsistency(graph,'<main><h1>Fixture Product</h1><p>$49 and $99</p></main>');
    assert.deepStrictEqual(result.checks.filter(c=>c.field.startsWith('Offer Price')).map(c=>c.status),['PASS','PASS']);
    assert.ok(result.checks.filter(c=>c.field.startsWith('Offer Price')).every(c=>c.message.includes('offer association')));
  });
});
