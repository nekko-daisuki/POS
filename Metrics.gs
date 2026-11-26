/* Shared, deterministic metrics used by the browser, GAS, and tests. */
var POSMetrics = (function () {
  function aggregate(lines, range, masterOrder) {
    range = range || {};
    var selected = lines.filter(function (x) { return (!range.from || x.day >= range.from) && (!range.to || x.day <= range.to); });
    var orderMap = new Map(), products = new Map(), categories = new Map(), hours = new Map(), days = new Map();
    var revenue = 0, productRevenue = 0, quantity = 0, guests = 0;
    selected.slice().sort(function(a,b){return a.timestamp-b.timestamp;}).forEach(function(x){
      var amount = x.price*x.quantity;
      // Discount entries reduce revenue, but are not merchandise and must never
      // increment items sold or appear in product/category sales rankings.
      // Category-name detection also covers records saved by older POS releases.
      var isAdjustment = x.isAdjustment === true || x.adjustmentType === 'fixed' || x.adjustmentType === 'rate' ||
        x.categoryName === '値引き' || x.categoryId === 'manual-discount' || amount < 0;
      var guestCount = !isAdjustment && x.isDrink ? x.quantity : 0;
      revenue += amount; guests += guestCount;
      var order = orderMap.get(x.orderNumber) || {orderNumber:x.orderNumber, quantity:0, revenue:0, guests:0};
      order.revenue += amount; order.guests += guestCount; orderMap.set(x.orderNumber,order);
      if (!isAdjustment) {
        quantity += x.quantity; productRevenue += amount; order.quantity += x.quantity;
        var pk=x.productId || 'name:'+x.name;
        var p=products.get(pk) || {id:pk,name:x.name,categoryNames:[],quantity:0,revenue:0};
        p.name=String(x.name).replace(/（セット価格）$/, '');
        if(p.categoryNames.indexOf(x.categoryName)<0)p.categoryNames.push(x.categoryName);
        p.quantity+=x.quantity;p.revenue+=amount;products.set(pk,p);
        var ck=x.categoryId || 'unknown';
        var c=categories.get(ck)||{id:ck,name:x.categoryName||'カテゴリ未設定',quantity:0,revenue:0};
        c.name=x.categoryName||'カテゴリ未設定';c.quantity+=x.quantity;c.revenue+=amount;categories.set(ck,c);
      }
      hours.set(x.hour,(hours.get(x.hour)||0)+amount);days.set(x.day,(days.get(x.day)||0)+amount);
    });
    masterOrder = masterOrder || {};
    function byMaster(ids){
      var positions=new Map((ids||[]).map(function(id,index){return [String(id),index];}));
      return function(a,b){
        var ai=positions.has(a.id)?positions.get(a.id):Infinity;
        var bi=positions.has(b.id)?positions.get(b.id):Infinity;
        if(ai!==bi)return ai<bi?-1:1;
        return a.id.localeCompare(b.id);
      };
    }
    function productShares(row){row.salesShare=productRevenue===0?0:row.revenue/productRevenue;row.quantityShare=quantity===0?0:row.quantity/quantity;return row;}
    function revenueShares(row){row.salesShare=revenue===0?0:row.revenue/revenue;return row;}
    return {
      overview:{revenue:revenue,guests:guests,guestAverage:guests?revenue/guests:0,orders:orderMap.size,orderAverage:orderMap.size?revenue/orderMap.size:0,quantity:quantity},
      orders:Array.from(orderMap.values()).sort(function(a,b){return a.orderNumber.localeCompare(b.orderNumber);}),
      products:Array.from(products.values()).map(productShares).sort(byMaster(masterOrder.products)),
      categories:Array.from(categories.values()).map(productShares).sort(byMaster(masterOrder.categories)),
      hours:Array.from(hours.entries()).sort().map(function(x){return revenueShares({name:x[0],revenue:x[1]});}),
      days:Array.from(days.entries()).sort().map(function(x){return revenueShares({name:x[0],revenue:x[1]});})
    };
  }
  function contrast(color){
    var hex=color.replace('#','');if(hex.length===3)hex=hex.split('').map(function(c){return c+c;}).join('');
    var rgb=[0,2,4].map(function(i){var n=parseInt(hex.slice(i,i+2),16)/255;return n<=0.04045?n/12.92:Math.pow((n+0.055)/1.055,2.4);});
    var l=rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
    return (l+0.05)/0.05>=1.05/(l+0.05)?'#17251f':'#ffffff';
  }
  return {aggregate:aggregate,contrast:contrast};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=POSMetrics;
