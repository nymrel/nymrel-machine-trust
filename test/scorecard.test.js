import { test, describe } from 'node:test';
import assert from 'node:assert';
import { runMachineTrustAudit } from '../dist/reporters/scorecard.js';

const fixedTimestamp = '2026-08-23T16:00:00.000Z';

describe('Audit scorecard evidence boundaries', () => {
  test('marks rendered-copy parity not measured when HTML is absent', () => {
    const scorecard = runMachineTrustAudit(
      {
        entity: {
          name: 'Independent Example',
          url: 'https://independent.example',
          description: 'A fictional independent business.',
        },
        robotsTxt: { posture: 'allow_ai_search_disallow_training' },
      },
      undefined,
      { fixedTimestamp }
    );
    const dom = scorecard.checks.find(
      (check) => check.id === 'DOM_STRUCTURED_DATA_PARITY'
    );

    assert.strictEqual(dom.status, 'WARN');
    assert.match(dom.message, /Not measured/);
    assert.strictEqual(scorecard.timestamp, fixedTimestamp);
  });

  test('fails the integrated audit for a false canonical legal identity', () => {
    const scorecard = runMachineTrustAudit(
      {
        entity: {
          name: 'Nymrel',
          legalName: 'Incorrect Legal Entity',
          url: 'https://nymrel.com/',
          description: 'A deliberately invalid canonical identity.',
        },
        robotsTxt: { posture: 'allow_ai_search_disallow_training' },
      },
      undefined,
      { fixedTimestamp }
    );
    const relationship = scorecard.checks.find(
      (check) => check.id === 'ENTITY_RELATIONSHIP_TRUTH'
    );

    assert.strictEqual(relationship.status, 'FAIL');
    assert.match(relationship.message, /Incorrect Legal Entity/);
    assert.ok(scorecard.failCount > 0);
  });

  test('reports the configured answer-first word-count range in the check title', () => {
    const scorecard = runMachineTrustAudit(
      {
        entity: {
          name: 'Range Example',
          url: 'https://range.example',
          description: 'A fictional custom-range configuration.',
        },
        robotsTxt: { posture: 'allow_ai_search_disallow_training' },
        answerFirst: {
          summary: 'Five clear words only today.',
          wordCountRange: [5, 7],
        },
      },
      undefined,
      { fixedTimestamp }
    );
    const wordCount = scorecard.checks.find(
      (check) => check.id === 'ANSWER_FIRST_WORD_COUNT'
    );

    assert.strictEqual(wordCount.status, 'PASS');
    assert.strictEqual(wordCount.title, 'Answer-First 5-7 Word Length');
  });
});

describe('Static HTML evidence scorecard does not launder warnings or claim a render', () => {
  const entity={name:'Fixture Org',url:'https://fixture.invalid',description:'Fictional fixture.'};
  const product={name:'Fixture Product',description:'Specialized mapping instrumentation workflow',offers:{price:49,priceCurrency:'USD'}};
  const check=(html)=>runMachineTrustAudit({entity,product},html,{fixedTimestamp}).checks.find(c=>c.id==='DOM_STRUCTURED_DATA_PARITY');
  test('wrong currency/amount becomes scorecard FAIL',()=>{
    const dom=check('<main><p>Fixture Org</p><h1>Fixture Product</h1><p>EUR 149.00</p></main>');
    assert.strictEqual(dom.status,'FAIL');assert.match(dom.message,/rendered visibility not measured/);
  });
  test('description WARN remains WARN in aggregate even with correct amount',()=>{
    const dom=check('<main><p>Fixture Org</p><h1>Fixture Product</h1><p>USD 49.00</p><p>Unrelated weather and gardens.</p></main>');
    assert.strictEqual(dom.status,'WARN');assert.ok(dom.score<100);assert.match(dom.message,/rendered visibility not measured/);
  });
  test('qualified price and matching copy pass bounded static evidence only',()=>{
    const dom=check('<main><p>Fixture Org</p><h1>Fixture Product</h1><p>USD 49.00</p><p>Specialized mapping instrumentation workflow</p></main>');
    assert.strictEqual(dom.status,'PASS');assert.strictEqual(dom.score,100);assert.match(dom.title,/Static HTML/);assert.match(dom.message,/rendered visibility not measured/);
  });
});
