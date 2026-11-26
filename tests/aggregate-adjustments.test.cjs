const assert=require('node:assert/strict');
const {createRuntime}=require('./gas-runtime.cjs');
const r=createRuntime();r.seed();
function c(name){return r.ok('bootstrap').categories.find(x=>x.name===name)}
function prod(name){return r.ok('bootstrap').products.find(x=>x.name===name)}
for(const name of ['コーヒー','フード'])r.ok('saveCategory',{...c(name),setTarget:true});
const discountCategory=r.ok('saveCategory',{name:'値引き',color:'#aaaaaa',isDrink:false}).categories.find(x=>x.name==='値引き');
r.ok('saveProduct',{name:'-50円',categoryId:discountCategory.id,price:-50});
const entries=[['ブレンド',2],['クッキー',4],['-50円',1]];
const paidAt='2026-11-29T06:00:00Z';
const items=entries.map(([name,quantity])=>({quote:prod(name).quote,quantity}));
const order=r.ok('checkout',{requestId:'regression-discount-stats-001',paidAt,items,adjustments:{fixedDiscount:100,percentDiscount:20}});
const original=r.ok('history',{query:order.orderNumber}).orders[0];
assert.equal(original.items.length,6); // 2 set-price food lines, legacy fixed, manual rate and fixed
assert.equal(original.revenue,900); // (1400 - 100 set - 50 legacy) * .8 - 100
assert.equal(original.quantity,6);
const dashboard=r.ok('dashboard');
assert.equal(dashboard.overview.orders,1);
assert.equal(dashboard.overview.quantity,6);
assert.equal(dashboard.overview.guests,2);
assert.equal(dashboard.orders[0].quantity,6);
assert.equal(dashboard.categories.length,2);
assert(!dashboard.categories.some(x=>x.name==='値引き'));
assert(!dashboard.products.some(x=>/値引き|割引き|-50円/.test(x.name)));
assert.equal(dashboard.products.reduce((s,x)=>s+x.quantity,0),6);
assert.equal(dashboard.categories.reduce((s,x)=>s+x.quantity,0),6);
assert.equal(dashboard.categories.reduce((s,x)=>s+x.revenue,0),1300); // discounted food already adjusted
assert(Math.abs(dashboard.products.reduce((s,x)=>s+x.salesShare,0)-1)<1e-12);
assert(Math.abs(dashboard.categories.reduce((s,x)=>s+x.quantityShare,0)-1)<1e-12);
const summary=r.sheets.get('注文サマリ').rows.slice(1);
assert.equal(Number(summary[0][1]),6);
const categories=r.sheets.get('カテゴリ別出数').rows.slice(1);
assert.equal(categories.length,2);
assert(categories.every(row=>row[0]!=='値引き'));
const products=r.sheets.get('商品別出数').rows.slice(1);
assert(products.every(row=>!['値引き','割引き (20%)','-50円'].includes(row[0])));
console.log('PASS aggregate discounts: legacy and manual excluded from quantity and groupings while net revenue remains');
