const assert=require('node:assert/strict');
const {createRuntime}=require('./gas-runtime.cjs');
const r=createRuntime();r.seed();
const c=r.ok('bootstrap');
const get=name=>c.products.find(x=>x.name===name);
const items=names=>names.map(([name,quantity])=>({quote:get(name).quote,quantity}));
const paidAt=new Date().toISOString();
function checkout(id,entries,adjustments){return r.ok('checkout',{requestId:id,paidAt,items:items(entries),adjustments:adjustments||{fixedDiscount:0,percentDiscount:0}});}
// The percentage must be applied to the subtotal BEFORE the fixed discount.
const first=checkout('manual-discount-1',[['ブレンド',2],['クッキー',1]],{fixedDiscount:50,percentDiscount:20});
const history=r.ok('history',{query:first.orderNumber}).orders[0];
assert.equal(history.revenue,710); // 950 - floor(950 * 20%) - 50
assert.equal(history.guests,2);
assert.equal(history.items.find(x=>x.name==='値引き').price,-50);
assert.equal(history.items.find(x=>x.name==='割引き (20%)').price,-190);
assert.deepEqual(history.items.slice(-2).map(x=>x.name),['割引き (20%)','値引き']);
assert.equal(r.ok('checkout',{requestId:'manual-discount-1',paidAt,items:items([['ブレンド',2],['クッキー',1]]),adjustments:{fixedDiscount:50,percentDiscount:20}}).orderNumber,first.orderNumber);
const second=checkout('manual-discount-2',[['ブレンド',1]],{fixedDiscount:100,percentDiscount:50});
assert.equal(r.ok('history',{query:second.orderNumber}).orders[0].revenue,100); // 400 - 200 - 100
const demo=checkout('manual-discount-demo',[['コロンビア',1]],{fixedDiscount:100,percentDiscount:20});
assert.equal(r.ok('history',{query:demo.orderNumber}).orders[0].revenue,300); // 500 * 0.8 - 100
const fraction=checkout('manual-discount-fraction',[['クッキー',1]],{fixedDiscount:1,percentDiscount:17});
assert.equal(r.ok('history',{query:fraction.orderNumber}).orders[0].revenue,124); // 150 - floor(25.5) - 1
assert.equal(r.call('checkout',{requestId:'manual-discount-bad-fixed',paidAt,items:items([['ブレンド',1]]),adjustments:{fixedDiscount:401,percentDiscount:0}}).success,false);
assert.equal(r.call('checkout',{requestId:'manual-discount-bad-rate',paidAt,items:items([['ブレンド',1]]),adjustments:{fixedDiscount:0,percentDiscount:101}}).success,false);
assert.equal(r.call('checkout',{requestId:'manual-discount-exceed-after-rate',paidAt,items:items([['ブレンド',1]]),adjustments:{fixedDiscount:201,percentDiscount:50}}).success,false);
assert.equal(r.call('checkout',{requestId:'manual-discount-100-percent-and-fixed',paidAt,items:items([['ブレンド',1]]),adjustments:{fixedDiscount:1,percentDiscount:100}}).success,false);
const fully=checkout('manual-discount-full',[['ブレンド',1]],{fixedDiscount:0,percentDiscount:100});
assert.equal(r.ok('history',{query:fully.orderNumber}).orders[0].revenue,0);
assert.equal(r.ok('dashboard').overview.revenue,710+100+300+124);
assert.equal(r.ok('cancelSale',{requestId:'manual-discount-cancel',orderNumber:second.orderNumber,amount:100,reason:'割引訂正',confirmRefund:true}).alreadyCanceled,false);
assert.equal(r.ok('dashboard').overview.revenue,710+300+124);
assert.equal(r.ok('dashboard').overview.cancelledTotal,100);
console.log('PASS manual discounts: percentage-first, fixed-second, floor rounding, validation, retry, history, dashboard and cancellation');
