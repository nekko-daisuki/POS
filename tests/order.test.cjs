const assert=require('assert'),{createRuntime}=require('./gas-runtime.cjs');const r=createRuntime();r.seed();
const snapshot=(list)=>list.map(x=>({id:x.id,revision:x.revision}));
let c=r.ok('bootstrap');const oldCats=c.categories.map(x=>x.id),oldProducts=c.products.map(x=>x.id),catPayload={kind:'Category',id:oldCats[0],targetId:oldCats[1],expectedOrder:snapshot(c.categories)};
c=r.ok('reorderCatalog',catPayload);assert.deepEqual(c.categories.map(x=>x.id),[oldCats[1],oldCats[0],...oldCats.slice(2)]);assert.deepEqual(c.products.map(x=>x.id),oldProducts);assert(!r.call('reorderCatalog',catPayload).success);
const p1=c.products[0],p2=c.products[2];const productPayload={kind:'Product',id:p1.id,targetId:p2.id,expectedOrder:snapshot(c.products)};c=r.ok('reorderCatalog',productPayload);assert.equal(c.products[0].id,p2.id);assert.equal(c.products[2].id,p1.id);assert.equal(c.products[0].categoryId,p2.categoryId);assert.equal(c.products[2].quote,p1.quote);
r.ok('checkout',{requestId:'order-test-sale-001',paidAt:new Date().toISOString(),items:[{quote:p1.quote,quantity:3},{quote:p2.quote,quantity:1}]});const m=r.ok('dashboard');assert.equal(m.products[0].id,p2.id);assert.equal(m.products[1].id,p1.id);
const stale={kind:'Product',id:c.products[0].id,targetId:c.products[1].id,expectedOrder:snapshot(c.products)};r.ok('saveProduct',{...c.products[0],name:'変更後'});assert(!r.call('reorderCatalog',stale).success);
assert(!r.call('reorderCatalog',{kind:'Bad'}).success);assert(!r.call('reorderCatalog',{...stale,expectedOrder:snapshot(r.ok('bootstrap').products),targetId:'missing'}).success);
const d=r.ok('bootstrap').products.at(-1);r.ok('deleteProduct',{id:d.id,revision:d.revision});const rawBefore=r.sheets.get('商品リスト').rows.findIndex(row=>row[0]===d.id);c=r.ok('bootstrap');r.ok('reorderCatalog',{kind:'Product',id:c.products[0].id,targetId:c.products[1].id,expectedOrder:snapshot(c.products)});assert.equal(r.sheets.get('商品リスト').rows.findIndex(row=>row[0]===d.id),rawBefore);
console.log('PASS ordering: persistent category/product order, unchanged categories/quotes, sales order, stale order/content rejection, invalid targets, inactive row preservation');

// Drag insertion moves the intervening rows, rather than swapping endpoints.
let current=r.ok('bootstrap');const before=current.products.map(x=>x.id),last=before.at(-1);
current=r.ok('reorderCatalog',{kind:'Product',id:last,targetId:before[0],placement:'before',expectedOrder:snapshot(current.products)});
assert.deepEqual(current.products.map(x=>x.id),[last,...before.slice(0,-1)]);
current=r.ok('reorderCatalog',{kind:'Product',id:last,targetId:before.at(-2),placement:'after',expectedOrder:snapshot(current.products)});
assert.deepEqual(current.products.map(x=>x.id),before);
const catStart=current.categories.map(x=>x.id);
current=r.ok('reorderCatalog',{kind:'Category',id:catStart[0],targetId:catStart.at(-1),placement:'after',expectedOrder:snapshot(current.categories)});
assert.deepEqual(current.categories.map(x=>x.id),[...catStart.slice(1),catStart[0]]);
assert(!r.call('reorderCatalog',{kind:'Product',id:current.products[0].id,targetId:current.products[1].id,placement:'invalid',expectedOrder:snapshot(current.products)}).success);
console.log('PASS drag insertion: last-to-first, first-to-last, intervening order, category moves, invalid placement');
