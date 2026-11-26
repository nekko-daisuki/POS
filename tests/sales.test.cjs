const assert=require('node:assert/strict');const {createRuntime}=require('./gas-runtime.cjs');
const r=createRuntime();r.seed();let p=r.ok('bootstrap').products[0];
let cat=r.ok('setSoldOut',{id:p.id,revision:p.revision,soldOut:true});assert.equal(cat.products[0].soldOut,true);assert.equal(r.call('setSoldOut',{...p,soldOut:false}).success,false);
p=cat.products[0];assert.equal(r.ok('setSoldOut',{...p,soldOut:false}).products[0].soldOut,false);
const today=r.ok('cashStatus').day,paidAt=new Date().toISOString();
function sale(id,date=paidAt){const payload={requestId:id,paidAt:date,items:[{quote:p.quote,quantity:2}]};return {payload,order:r.ok('checkout',payload).orderNumber};}
const first=sale('sale-cancel-test-001');const before=r.ok('cashStatus');assert.equal(before.sales,800);
const cancel={requestId:'cancel-test-001',orderNumber:first.order,amount:800,reason:'入力間違い',confirmRefund:true};
assert.equal(r.call('cancelSale',{...cancel,confirmRefund:false}).success,false);assert.equal(r.call('cancelSale',{...cancel,amount:400}).success,false);assert.equal(r.call('cancelSale',{...cancel,reason:'=evil'}).success,false);
assert.equal(r.ok('cancelSale',cancel).alreadyCanceled,false);assert.equal(r.ok('cancelSale',cancel).alreadyCanceled,true);assert.equal(r.sheets.get('会計取消').getLastRow(),2);
assert.equal(r.sheets.get('注文履歴').getLastRow(),2);assert.equal(r.sheets.get('注文サマリ').getLastRow(),1);assert.equal(r.ok('history').orders[0].cancellation.reason,'入力間違い');
r.ok('checkout',first.payload);let d=r.ok('dashboard');assert.equal(d.overview.revenue,0);assert.equal(d.overview.orders,0);assert.equal(d.overview.guests,0);assert.equal(d.overview.quantity,0);assert.equal(d.overview.cancelledCount,1);assert.equal(d.overview.cancelledTotal,800);assert.equal(d.reportRows[0].day,today);assert.equal(d.reportRows[0].cancelledCount,1);
assert.equal(r.ok('cashStatus').sales,0);assert.notEqual(r.ok('cashStatus').salesToken,before.salesToken);
assert.equal(r.call('saveCashInspection',{requestId:'stale-cash-cancel',day:today,salesToken:before.salesToken,opening:1000,cashIn:0,cashOut:0,counts:Array(10).fill(0),note:''}).success,false);
// Refund a previous-day sale today: cash decreases today, previous-day gross stays intact.
const old=sale('sale-previous-day',new Date(Date.now()-86400000).toISOString());assert.equal(r.ok('cashStatus').sales,0);
r.ok('cancelSale',{...cancel,requestId:'cancel-previous-day',orderNumber:old.order});assert.equal(r.ok('cashStatus').sales,-800);
assert.equal(r.ok('dashboard',{from:today,to:today}).overview.cancelledTotal,1600);
const cash=r.ok('cashStatus');assert.equal(r.ok('saveCashInspection',{requestId:'cash-after-refund',day:today,salesToken:cash.salesToken,opening:2000,cashIn:0,cashOut:0,counts:Array(10).fill(0),note:''}).theoretical,1200);
const live=sale('sale-still-live');d=r.ok('dashboard');assert.equal(d.overview.revenue,800);assert.equal(d.reportRows.find(x=>x.day===today).orders,1);
assert.equal(r.call('cancelSale',{...cancel,orderNumber:live.order}).success,false);
r.setFault(name=>name==='注文サマリ');assert(r.ok('cancelSale',{...cancel,requestId:'cancel-agg-failure',orderNumber:live.order}).warning);assert.equal(r.ok('dashboard').overview.revenue,0);assert.equal(r.ok('cancelSale',{...cancel,requestId:'cancel-agg-failure',orderNumber:live.order}).alreadyCanceled,true);
// Existing installations create the cancellation ledger on first access.
const legacy=createRuntime();legacy.sheets.delete('会計取消');assert.equal(legacy.ok('dashboard').overview.cancelledCount,0);assert(legacy.sheets.has('会計取消'));
console.log('PASS sales: stock status, stale revision, cancellation audit, validation, deduplication, retry, metrics, daily reports, cross-day cash refunds, stale inspection, aggregate failure, migration');
