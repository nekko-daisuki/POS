const assert=require('assert');const {createRuntime}=require('./gas-runtime.cjs');
const r=createRuntime();r.seed();
// Migration: existing installations create only the new sheet on first access.
r.sheets.delete('在高点検');const a=r.ok('cashStatus');assert(r.sheets.has('在高点検'));assert.equal(a.sales,0);assert.equal(a.records.length,0);
function payload(status,id='cash-inspection-001'){return {requestId:id,day:status.day,salesToken:status.salesToken,opening:10000,cashIn:2000,cashOut:1000,counts:[1,0,0,1,0,0,0,0,0,0],note:'開店時'};}
const p=payload(a),saved=r.ok('saveCashInspection',p);assert.equal(saved.actual,11000);assert.equal(saved.theoretical,11000);assert.equal(saved.difference,0);assert(!isNaN(Date.parse(saved.checkedAt)));
assert.deepEqual(r.ok('saveCashInspection',p),saved);assert.equal(r.ok('cashStatus').records.length,1);
assert.equal(r.call('saveCashInspection',{...p,opening:9000}).success,false);
const product=r.ok('bootstrap').products.find(x=>x.name==='ブレンド');r.ok('checkout',{requestId:'cash-test-sale-001',paidAt:new Date().toISOString(),items:[{quote:product.quote,quantity:2}]});
assert.equal(r.call('saveCashInspection',payload(a,'cash-inspection-002')).success,false);
const b=r.ok('cashStatus');assert.equal(b.sales,800);assert.equal(b.last.theoretical,11000); // old snapshots never change
const q=payload(b,'cash-inspection-002');const s=r.ok('saveCashInspection',q);assert.equal(s.theoretical,11800);assert.equal(s.difference,-800);
assert.equal(r.call('saveCashInspection',{...q,requestId:'cash-invalid-001',counts:[-1,...q.counts.slice(1)]}).success,false);
assert.equal(r.call('saveCashInspection',{...q,requestId:'cash-invalid-002',opening:0,cashOut:10000}).success,false);
assert.equal(r.call('saveCashInspection',{...q,requestId:'cash-invalid-003',day:'2000-01-01'}).success,false);
assert.equal(r.call('saveCashInspection',{...q,requestId:'cash-invalid-004',note:'=1+1'}).success,false);
const c=r.ok('cashStatus');const mismatch=payload(c,'cash-retry-after-sale');const first=r.ok('saveCashInspection',mismatch);
r.ok('checkout',{requestId:'cash-test-sale-002',paidAt:new Date().toISOString(),items:[{quote:product.quote,quantity:1}]});
assert.deepEqual(r.ok('saveCashInspection',mismatch),first); // retry after more sales returns original snapshot
const rows=r.sheets.get('在高点検').rows;assert.equal(rows[0].length,21);assert.equal(rows[1][10],1);assert.equal(rows[1][13],1);
console.log('PASS cash: migration, denominations, theory/difference, server timestamp, history, sales concurrency, immutable snapshots, idempotent retries, validation');
