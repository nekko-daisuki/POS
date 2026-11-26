const assert=require('node:assert/strict');
const {createRuntime}=require('./gas-runtime.cjs');
const r=createRuntime();r.seed();
function cat(name){return r.ok('bootstrap').categories.find(x=>x.name===name)}
function product(name){return r.ok('bootstrap').products.find(x=>x.name===name)}
function setTarget(name,value=true){const c=cat(name);return r.ok('saveCategory',{...c,setTarget:value});}
function sale(id,entries,adjustments={}){
 const items=entries.map(([name,quantity])=>({quote:product(name).quote,quantity}));
 return r.ok('checkout',{requestId:id,paidAt:'2026-11-29T01:23:27Z',items,adjustments});
}
function order(number){return r.ok('history',{query:number}).orders[0]}
// No preconfigured groups: no automatic discount.
let s=sale('set-disabled-001',[['ブレンド',2],['クッキー',4]]);
assert.equal(order(s.orderNumber).revenue,1400);
// Category flags are explicitly selected. Drink status determines side of the set.
setTarget('コーヒー');setTarget('ラテ');setTarget('フード');
assert.equal(cat('コーヒー').setTarget,true);assert.equal(cat('フード').setTarget,true);
assert.equal(product('クッキー').setTarget,true);
s=sale('set-coffee2-food4',[['ブレンド',2],['クッキー',4]]);
let o=order(s.orderNumber);
assert.equal(o.revenue,1300); // 800 + 600 - 2*50
assert.equal(o.guests,2);
assert.equal(o.quantity,6);
assert.deepEqual(o.items.map(x=>[x.name,x.price,x.quantity]),[
 ['ブレンド',400,2],['クッキー（セット価格）',100,2],['クッキー',150,2]
]);
// When drinks outnumber food, each food can be paired only once.
s=sale('set-coffee4-food2',[['ブレンド',4],['クッキー',2]]);
o=order(s.orderNumber);assert.equal(o.revenue,1800);assert.equal(o.quantity,6);assert.equal(o.guests,4);
// A latte is also a drink-side set category.
s=sale('set-latte1-food1',[['カフェラテ',1],['クッキー',1]]);
assert.equal(order(s.orderNumber).revenue,600);
// Mixed food categories/quantities: earliest food line receives the first matching portions.
s=sale('set-mixed-foods',[['マフィン',2],['ブレンド',2],['クッキー',2]]);
o=order(s.orderNumber);assert.equal(o.revenue,1400); // 400+800+300-100
assert.deepEqual(o.items.map(x=>[x.name,x.price,x.quantity]),[
 ['マフィン（セット価格）',150,2],['ブレンド',400,2],['クッキー',150,2]
]);
// No drink in order or no food in order means no discount.
s=sale('set-food-only',[['クッキー',4]]);assert.equal(order(s.orderNumber).revenue,600);
s=sale('set-drink-only',[['ブレンド',4]]);assert.equal(order(s.orderNumber).revenue,1600);
// Other (non-eligible) drink category does not count.
s=sale('set-softdrink-not-counted',[['レモンスカッシュ',2],['クッキー',2]]);
assert.equal(order(s.orderNumber).revenue,700);
// Removing target setting stops discount for new quotes.
setTarget('コーヒー',false);
s=sale('set-offagain',[['ブレンド',2],['クッキー',2]]);
assert.equal(order(s.orderNumber).revenue,1100);
// Price adjustments in the payment dialog apply after the set price.
setTarget('コーヒー',true);
s=sale('set-manual-combination',[['ブレンド',2],['クッキー',4]],{percentDiscount:20,fixedDiscount:100});
o=order(s.orderNumber);
assert.equal(o.revenue,940); // 1300*0.8 - 100
assert.equal(o.quantity,6); // discounts do not count as sold items
assert.equal(o.guests,2);
assert.equal(o.items.find(x=>x.name==='割引き (20%)').price,-260);
assert.equal(o.items.find(x=>x.name==='値引き').price,-100);
// Repeating the exact same request must not duplicate discounted order lines.
const before=r.sheets.get('注文履歴').getLastRow();
const inputs={requestId:'set-repeat-001',paidAt:'2026-11-29T01:25:27Z',items:[{quote:product('ブレンド').quote,quantity:1},{quote:product('クッキー').quote,quantity:2}]};
const a=r.ok('checkout',inputs),b=r.ok('checkout',inputs);
assert.equal(a.orderNumber,b.orderNumber);
assert.equal(r.sheets.get('注文履歴').getLastRow(),before+3);
assert.equal(order(a.orderNumber).revenue,650); // 400+300-50
// Existing six-column sheets are safely migrated in place without deleting categories.
const legacy=createRuntime();legacy.seed();const sh=legacy.sheets.get('商品カテゴリ');
sh.rows.forEach(row=>row.length=6);
assert.equal(sh.rows[0].length,6);
const oldLen=sh.rows.length;
const categories=legacy.ok('bootstrap').categories;
assert.equal(sh.rows[0][6],'set_target');assert.equal(sh.rows.length,oldLen);
assert(categories.every(x=>x.setTarget===false));
assert.equal(legacy.ok('bootstrap').features.setDiscount,true);
assert.equal(legacy.ok('bootstrap').serverVersion,'2.14.2');
assert.equal(legacy.ctx.checkSetDiscountSetup().headerG,'set_target');
// setupV2 must repair a legacy six-column sheet even if the G column was physically deleted.
sh.rows.forEach(row=>row.length=6);sh.maxCols=6;
legacy.ctx.setupV2_();
assert.equal(sh.rows[0][6],'set_target');
assert(sh.rows.slice(1).every(row=>row[6]===false));
assert.equal(sh.rows[1][0],legacy.ok('bootstrap').categories[0].id);
console.log('PASS set discounts: category toggle and migration, exact pair count, mixed food, signed server price, retry, payment discounts, live capability, setupV2 repair and reports');
