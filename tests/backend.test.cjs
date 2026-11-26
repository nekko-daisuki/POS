const assert=require('assert');const {createRuntime}=require('./gas-runtime.cjs');const metrics=require('../public/core.js');
const r=createRuntime();assert.equal(r.ok('bootstrap').categories.length,0);assert(r.call('bootstrap').success);
r.seed();let cat=r.ok('bootstrap');const product=name=>cat.products.find(p=>p.name===name);
function payload(id,items,paidAt='2026-11-29T01:23:27Z'){return {requestId:id,paidAt,items:items.map(([name,quantity])=>({quote:product(name).quote,quantity}))};}
const p1=payload('request-first-001',[['ブレンド',2],['カフェラテ',1],['クッキー',3]]),p2=payload('request-second-002',[['エチオピア',2],['チョコレート',2]],'2026-11-29T01:25:10Z');
assert.equal(r.ok('checkout',p1).orderNumber,'20261129-001');assert.equal(r.ok('checkout',p2).orderNumber,'20261129-002');for(let i=0;i<20;i++)assert.equal(r.ok('checkout',p1).orderNumber,'20261129-001');
let dash=r.ok('dashboard',{});assert.deepEqual(dash.overview,{revenue:2850,guests:5,guestAverage:570,orders:2,orderAverage:1425,quantity:10,cancelledCount:0,cancelledTotal:0});
assert.deepEqual(r.sheets.get('注文サマリ').rows.slice(1),[['20261129-001',6,1750,3],['20261129-002',4,1100,2]]);assert.equal(dash.hours[0].name,'20261129-10');assert.equal(dash.hours[0].revenue,2850);assert(Math.abs(dash.products.reduce((a,x)=>a+x.salesShare,0)-1)<1e-12);
let c=cat.categories.find(x=>x.name==='コーヒー');r.ok('saveCategory',{...c,name:'珈琲',isDrink:false});assert(!r.call('saveCategory',{...c,name:'競合'}).success);assert(!r.call('deleteCategory',{id:c.id,revision:c.revision+1}).success);
cat=r.ok('bootstrap');const p3=payload('request-third-003',[['ブレンド',1]],'2026-11-29T02:00:00Z');r.ok('checkout',p3);dash=r.ok('dashboard',{});assert.equal(dash.overview.guests,5);assert.equal(r.ok('history',{query:'20261129-003'}).orders[0].guests,0);
// Old, server-signed quote preserves the amount and drink count after edits.
const oldQuote=p1.items[0].quote;let prod=product('ブレンド');r.ok('saveProduct',{...prod,name:'ブレンド新版',price:600});r.ok('checkout',{requestId:'request-oldquote-004',paidAt:'2026-11-29T03:00:00Z',items:[{quote:oldQuote,quantity:1}]});assert.equal(r.ok('history',{query:'20261129-004'}).orders[0].revenue,400);assert.equal(r.ok('history',{query:'20261129-004'}).orders[0].guests,1);
const tampered=oldQuote.split('.');tampered[0]=Buffer.from(JSON.stringify({id:'evil',price:1,name:'改ざん'})).toString('base64url');assert(!r.call('checkout',{requestId:'request-tampered',paidAt:p1.paidAt,items:[{quote:tampered.join('.'),quantity:1}]}).success);
cat=r.ok('bootstrap');const cookie=product('クッキー');r.ok('deleteProduct',cookie);assert(!r.ok('bootstrap').products.some(x=>x.id===cookie.id));assert(r.ok('dashboard',{}).products.some(x=>x.name==='クッキー'));
const next=payload('request-nextday-001',[['エチオピア',1]],'2026-11-29T15:00:00Z');assert.equal(r.ok('checkout',next).orderNumber,'20261130-001');assert.equal(r.ok('dashboard',{from:'2026-11-30',to:'2026-11-30'}).overview.orders,1);
// Failure after reservation recovers the same receipt and order number.
const interrupted=payload('request-interrupted',[['エチオピア',1]],'2026-11-29T04:00:00Z');r.setFault((name)=>name==='注文履歴');assert(!r.call('checkout',interrupted).success);assert.equal(r.ok('checkout',interrupted).orderNumber,'20261129-005');assert.equal(r.ok('history',{query:'20261129-005'}).total,1);
const interruptedCommit=payload('request-commit-fail',[['エチオピア',1]],'2026-11-29T05:00:00Z');r.setFault((name,row,col)=>name==='_POS会計記録'&&col===6);assert(!r.call('checkout',interruptedCommit).success);assert.equal(r.ok('checkout',interruptedCommit).orderNumber,'20261129-006');assert.equal(r.ok('history',{query:'20261129-006'}).orders[0].items.length,1);
const aggregationFailure=payload('request-agg-fail',[['エチオピア',1]],'2026-11-29T06:00:00Z');r.setFault(name=>name==='注文サマリ');const partial=r.ok('checkout',aggregationFailure);assert(partial.warning);assert.equal(r.ok('checkout',aggregationFailure).orderNumber,partial.orderNumber);
// Manual cancellation does not resurrect on a delayed retry.
r.sheets.get('注文履歴').rows=r.sheets.get('注文履歴').rows.filter((row,i)=>i===0||row[0]!=='20261129-001');r.ok('refreshAggregates');r.ok('checkout',p1);assert.equal(r.ok('history',{query:'20261129-001'}).total,0);
assert.deepEqual(metrics.aggregate([]).overview,{revenue:0,guests:0,guestAverage:0,orders:0,orderAverage:0,quantity:0});assert.equal(metrics.contrast('#ffffff'),'#17251f');
r.properties.set('POS_V2_SEQ_20261130','999');assert(!r.call('checkout',payload('request-limit-999',[['エチオピア',1]],'2026-11-30T02:00:00Z')).success);
assert(!r.call('dashboard',{from:'2026-12-01',to:'2026-11-01'}).success);
console.log('PASS backend: password-free startup, CRUD, stale revisions, deletion guards, snapshots, guests, metrics/shares, day reset, retry deduplication, interrupted writes, manual cancellation, daily limit');
