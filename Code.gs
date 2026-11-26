/** 知恵の庭 POS v2 — 新スプレッドシート専用。setupV2を一度実行してください。 */
const V2_SHEET_ID='1aI7NLHE4Z8Wn9ck_PB8aRvvXM7KuWuY_THWfRs0Gi_Q';
const V2_TZ='Asia/Tokyo';
const V2_SCHEMA={
 '会計取消':['送信ID','注文番号','取消日時','取消金額','理由'],
 '在高点検':['送信ID','営業日','点検日時','釣銭準備金','当日売上','会計外入金累計','会計外出金累計','実在高','理論在高','差異','10000円枚数','5000円枚数','2000円枚数','1000円枚数','500円枚数','100円枚数','50円枚数','10円枚数','5円枚数','1円枚数','メモ'],
 '商品カテゴリ':['id','name','color','is_drink','active','revision','set_target'],
 '商品リスト':['id','name','category_id','price','active','revision'],
 '注文履歴':['注文番号','日時','商品','単価','数量','小計'],
 '注文サマリ':['注文番号','数量','合計金額','客数'],
 '商品別出数':['商品','出数','売上','数量構成比','売上構成比'],
 'カテゴリ別出数':['カテゴリ名','出数','売上','数量構成比','売上構成比'],
 '時間帯別売上':['時間帯','売上金額','構成比'],
 '_POS会計記録':['送信ID','注文番号','日時','署名','会計情報','完了'],
};
function doGet(){return HtmlService.createHtmlOutputFromFile('Index').setTitle('知恵の庭 POS v2').addMetaTag('viewport','width=device-width, initial-scale=1');}
function doPost(e){
 let result;
 try{const p=e&&e.parameter||{};result=apiV2(p.action,JSON.parse(p.payload||'{}'));}
 catch(error){result={success:false,error:String(error.message||error)};}
 return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
function apiV2(action,payload){
 try{
  payload=payload||{};
  return {success:true,data:v2Lock_(()=>{
   if(action==='reorderCatalog')return v2ReorderCatalog_(payload);
   if(action==='cashStatus')return v2CashStatus_();
   if(action==='saveCashInspection')return v2CashSave_(payload);
   if(action==='bootstrap')return v2Catalog_();
   if(action==='history')return v2History_(payload);
   if(action==='dashboard')return v2Dashboard_(payload);
   if(action==='setSoldOut')return v2SetSoldOut_(payload);
   if(action==='cancelSale')return v2CancelSale_(payload);
   if(action==='saveCategory')return v2SaveCategory_(payload);
   if(action==='deleteCategory')return v2DeleteCategory_(payload);
   if(action==='saveProduct')return v2SaveProduct_(payload);
   if(action==='deleteProduct')return v2DeleteProduct_(payload);
   if(action==='checkout')return v2Checkout_(payload);
   if(action==='refreshAggregates'){v2Rebuild_();return {updated:true};}
   throw new Error('未対応の操作です');
  })};
 }catch(error){return {success:false,error:String(error.message||error),code:error.code||'ERROR'};}
}
function v2Lock_(fn){const lock=LockService.getScriptLock();lock.waitLock(30000);try{return fn();}finally{try{SpreadsheetApp.flush();}finally{lock.releaseLock();}}}
function v2SS_(){return SpreadsheetApp.openById(V2_SHEET_ID);}
function v2Props_(){return PropertiesService.getScriptProperties();}
function v2Hash_(value){return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(value),Utilities.Charset.UTF_8)).replace(/=+$/,'');}
function v2Secret_(){const secret=v2Props_().getProperty('POS_V2_SECRET');if(!secret)throw new Error('setupV2を先に実行してください');return secret;}
// v2.14.1: older six-column category masters are extended in place.
// Never alter the original A:F columns, their IDs, order, revisions, or values.
function v2MigrateCategorySheet_(sh){
 if(!sh||!sh.getLastRow())return;
 const old=['id','name','color','is_drink','active','revision'];
 const firstSix=sh.getRange(1,1,1,6).getValues()[0];
 if(JSON.stringify(firstSix)!==JSON.stringify(old))return; // v2Sheet_ will reject an incompatible format.
 const last=sh.getLastRow();
 v2Size_(sh,last,7); // A six-column sheet may have no physical G column yet.
 const current=sh.getRange(1,1,1,7).getValues()[0];
 if(current[6]!==''&&current[6]!=='set_target')return;
 const column=sh.getRange(1,7,last,1).getValues();
 if(current[6]===''){
  // A formerly empty G column is safe to take over; never overwrite user data.
  if(column.slice(1).some(row=>row[0]!==''))throw new Error('商品カテゴリG列に既存データがあります。バックアップ後にG列を確認してください');
  column[0][0]='set_target';
 }
 let changed=current[6]==='';
 for(let i=1;i<column.length;i++){
  if(column[i][0]===''){
   column[i][0]=false;changed=true;
  }
 }
 if(changed)sh.getRange(1,7,last,1).setValues(column);
}
function v2Sheet_(name){
 const sh=v2SS_().getSheetByName(name);if(!sh)throw new Error(name+'がありません。setupV2を実行してください');
 if(name==='商品カテゴリ')v2MigrateCategorySheet_(sh);
 const header=sh.getRange(1,1,1,Math.max(sh.getLastColumn(),V2_SCHEMA[name].length)).getValues()[0];
 if(JSON.stringify(header)!==JSON.stringify(V2_SCHEMA[name]))throw new Error(name+'の列がv2形式ではありません。既存シートを別名で保存してからsetupV2を実行してください');
 return sh;
}
function v2Rows_(name){const sh=v2Sheet_(name);return sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,V2_SCHEMA[name].length).getValues():[];}
function v2Size_(sh,rows,cols){if(sh.getMaxRows()<rows)sh.insertRowsAfter(sh.getMaxRows(),rows-sh.getMaxRows());if(sh.getMaxColumns()<cols)sh.insertColumnsAfter(sh.getMaxColumns(),cols-sh.getMaxColumns());}
function v2Append_(name,rows){if(!rows.length)return;const sh=v2Sheet_(name);v2Size_(sh,sh.getLastRow()+rows.length,V2_SCHEMA[name].length);sh.getRange(sh.getLastRow()+1,1,rows.length,V2_SCHEMA[name].length).setValues(rows);}
function v2Replace_(name,rows){const sh=v2Sheet_(name),width=V2_SCHEMA[name].length,old=sh.getLastRow();v2Size_(sh,rows.length+1,width);sh.getRange(1,1,rows.length+1,width).setValues([V2_SCHEMA[name],...rows]);if(old>rows.length+1)sh.getRange(rows.length+2,1,old-rows.length-1,width).clearContent();}
function v2True_(value){return value===true||value===1||String(value).toLowerCase()==='true';}
function v2Name_(value){const name=String(value||'').trim();if(!name||name.length>80||/^[=+@]/.test(name))throw new Error('名前は1〜80文字で入力してください（先頭の = + @ は使用不可）');return name;}
function v2Catalog_(){
 const categories=v2Rows_('商品カテゴリ').filter(r=>r[0]&&v2True_(r[4])).map(r=>({id:String(r[0]),name:String(r[1]),color:String(r[2]),isDrink:v2True_(r[3]),setTarget:v2True_(r[6]),revision:Number(r[5])}));
 const categoryMap=new Map(categories.map(c=>[c.id,c]));
 const products=v2Rows_('商品リスト').filter(r=>r[0]&&v2True_(r[4])&&categoryMap.has(String(r[2]))).map(r=>{
  const category=categoryMap.get(String(r[2]));
  const product={id:String(r[0]),name:String(r[1]),categoryId:String(r[2]),price:Number(r[3]),revision:Number(r[5]),setTarget:category.setTarget,isDrink:category.isDrink,soldOut:v2Props_().getProperty('POS_V2_SOLD_OUT_'+r[0])==='1'};
  product.quote=v2SignQuote_({id:product.id,name:product.name,price:product.price,categoryId:category.id,categoryName:category.name,isDrink:category.isDrink,setTarget:category.setTarget});return product;
 });
 return {categories,products,serverVersion:'2.14.2',features:{setDiscount:true,discountsExcludedFromCounts:true}};
}
function v2SignQuote_(snapshot){const body=Utilities.base64EncodeWebSafe(JSON.stringify(snapshot),Utilities.Charset.UTF_8).replace(/=+$/,'');return body+'.'+Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body,v2Secret_(),Utilities.Charset.UTF_8)).replace(/=+$/,'');}
function v2DecodeQuote_(quote){
 const parts=String(quote||'').split('.');if(parts.length!==2)throw new Error('商品情報を再読み込みしてください');
 const signature=Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0],v2Secret_(),Utilities.Charset.UTF_8)).replace(/=+$/,'');
 if(signature!==parts[1])throw new Error('商品情報の署名が不正です');
 return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8'));
}
function v2Find_(rows,id){const i=rows.findIndex(r=>String(r[0])===String(id));if(i<0)throw new Error('対象が見つかりません。再読み込みしてください');return i;}
function v2Revision_(row,revision){if(Number(row[5])!==Number(revision))throw new Error('他の端末で変更されました。再読み込みしてから編集してください');}
function v2SaveCategory_(p){
 const rows=v2Rows_('商品カテゴリ'),name=v2Name_(p.name),color=String(p.color||'').trim();
 if(typeof p.isDrink!=='boolean')throw new Error('ドリンク扱いの設定を確認してください');
 if(p.setTarget!==undefined&&typeof p.setTarget!=='boolean')throw new Error('セット対象の設定を確認してください');
 if(!/^#[0-9a-f]{6}$/i.test(color))throw new Error('色は#225903の形式で指定してください');
 if(rows.some(r=>v2True_(r[4])&&r[1]===name&&r[0]!==p.id))throw new Error('同じカテゴリ名が存在します');
 if(p.id){const i=v2Find_(rows,p.id);v2Revision_(rows[i],p.revision);if(!v2True_(rows[i][4]))throw new Error('削除済みです');rows[i]=[p.id,name,color,Boolean(p.isDrink),true,Number(rows[i][5])+1,p.setTarget===undefined?v2True_(rows[i][6]):p.setTarget];}
 else rows.push([Utilities.getUuid(),name,color,Boolean(p.isDrink),true,1,Boolean(p.setTarget)]);
 v2Replace_('商品カテゴリ',rows);return v2Catalog_();
}
function v2DeleteCategory_(p){
 const rows=v2Rows_('商品カテゴリ'),i=v2Find_(rows,p.id);v2Revision_(rows[i],p.revision);
 if(v2Rows_('商品リスト').some(r=>v2True_(r[4])&&String(r[2])===String(p.id)))throw new Error('このカテゴリの商品を移動または削除してから、カテゴリを削除してください');
 rows[i][4]=false;rows[i][5]=Number(rows[i][5])+1;v2Replace_('商品カテゴリ',rows);return v2Catalog_();
}
function v2SaveProduct_(p){
 const rows=v2Rows_('商品リスト'),name=v2Name_(p.name),price=Number(p.price);
 if(!Number.isSafeInteger(price)||Math.abs(price)>1000000)throw new Error('価格は±1,000,000円以内の整数で入力してください');
 const discountCategory=v2Rows_('商品カテゴリ').find(r=>String(r[0])===String(p.categoryId)&&v2True_(r[4]));
 if(!discountCategory)throw new Error('カテゴリを選択してください');
 if(String(discountCategory[1])==='値引き'&&/^([1-9]\d?|100)\s*[%％]\s*引き$/.test(name)&&price!==0)throw new Error('割合値引きの価格は0円にしてください');
 if(rows.some(r=>v2True_(r[4])&&r[1]===name&&r[0]!==p.id))throw new Error('同じ商品名が存在します');
 if(p.id){const i=v2Find_(rows,p.id);v2Revision_(rows[i],p.revision);if(!v2True_(rows[i][4]))throw new Error('削除済みです');rows[i]=[p.id,name,p.categoryId,price,true,Number(rows[i][5])+1];}
 else rows.push([Utilities.getUuid(),name,p.categoryId,price,true,1]);
 v2Replace_('商品リスト',rows);return v2Catalog_();
}
function v2DeleteProduct_(p){const rows=v2Rows_('商品リスト'),i=v2Find_(rows,p.id);v2Revision_(rows[i],p.revision);rows[i][4]=false;rows[i][5]=Number(rows[i][5])+1;v2Replace_('商品リスト',rows);return v2Catalog_();}
function v2Range_(p){const from=String(p.from||''),to=String(p.to||'');if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))throw new Error('期間の指定が不正です');return {from,to};}
// 0円で登録された「値引き」カテゴリの「20%引き」などを会計全体の値引きとして扱う。
function v2PercentageDiscount_(item){
 if(item.categoryName!=='値引き'||item.price!==0)return 0;
 const match=/^([1-9]\d?|100)\s*[%％]\s*引き$/.exec(item.name);
 return match?Number(match[1]):0;
}
function v2NormalizeAdjustments_(p){
 const raw=p&&typeof p.adjustments==='object'&&p.adjustments?p.adjustments:{};
 const fixed=Number(raw.fixedDiscount||0),percent=Number(raw.percentDiscount||0);
 if(!Number.isSafeInteger(fixed)||fixed<0||fixed>100000000)throw new Error('値引き額を確認してください');
 if(!Number.isSafeInteger(percent)||percent<0||percent>100)throw new Error('割引率を確認してください');
 return {fixedDiscount:fixed,percentDiscount:percent};
}
function v2Checkout_(p){
 const requestId=String(p.requestId||'');if(!/^[\w-]{10,120}$/.test(requestId))throw new Error('送信IDが不正です');
 const paidAt=new Date(p.paidAt);if(!Number.isFinite(paidAt.getTime()))throw new Error('会計日時が不正です');
 if(!Array.isArray(p.items)||!p.items.length||p.items.length>100)throw new Error('会計の商品数を確認してください');
 const seen=new Set(),seenNames=new Set(),adjustments=v2NormalizeAdjustments_(p);
 const items=p.items.map(item=>{const snapshot=v2DecodeQuote_(item.quote),quantity=Number(item.quantity);if(seenNames.has(snapshot.name))throw new Error('同名の別商品が会計内にあります。入力をクリアして商品を選び直してください');if(seen.has(snapshot.id)||!Number.isSafeInteger(quantity)||quantity<1||quantity>999)throw new Error('数量は1〜999、商品は重複なしで指定してください');seen.add(snapshot.id);seenNames.add(snapshot.name);return {...snapshot,quantity};});
 // 割引額はクライアントから受け取らず、署名済みの商品価格をもとにサーバー側で算出する。
 const percentageItems=items.filter(x=>v2PercentageDiscount_(x)>0);
 if(percentageItems.length>1)throw new Error('割合値引きは1種類のみ使用できます');
 if(percentageItems.length){
  const discountItem=percentageItems[0],rate=v2PercentageDiscount_(discountItem);
  if(discountItem.quantity!==1)throw new Error('割合値引きは1会計につき1回のみ使用できます');
  const base=items.filter(x=>x!==discountItem).reduce((sum,x)=>sum+x.price*x.quantity,0);
  if(!Number.isSafeInteger(base)||base<=0)throw new Error('割合値引きの対象となる注文金額がありません');
  discountItem.price=-Math.floor(base*rate/100); // 1円未満切り捨て
  discountItem.discountPercent=rate;
  discountItem.isDrink=false;
 }
 // Bundle: each eligible drink can pair with one eligible food, discounting that food by 50 yen.
 // Food rows are split by price when only some of their quantity is paired; counts remain accurate.
 const eligibleDrinkCount=items.filter(x=>x.setTarget===true&&x.isDrink===true&&x.price>0)
   .reduce((sum,x)=>sum+x.quantity,0);
 let remaining=Math.min(eligibleDrinkCount,items.filter(x=>x.setTarget===true&&x.isDrink===false&&x.price>=50)
   .reduce((sum,x)=>sum+x.quantity,0));
 const expanded=[];
 items.forEach(x=>{
  const eligible=x.setTarget===true&&x.isDrink===false&&x.price>=50;
  const count=eligible?Math.min(remaining,x.quantity):0;
  if(count){expanded.push({...x,name:x.name+'（セット価格）',price:x.price-50,quantity:count,setDiscount:50});remaining-=count;}
  if(count<x.quantity)expanded.push({...x,quantity:x.quantity-count});
 });
 items.splice(0,items.length,...expanded);
 const baseTotal=items.reduce((sum,x)=>sum+x.price*x.quantity,0);if(!Number.isSafeInteger(baseTotal)||baseTotal<0)throw new Error('合計金額を確認してください');
 // The server uses the same precedence as the checkout screen: rate -> fixed.
 if(adjustments.percentDiscount>0&&baseTotal<=0)throw new Error('割引きの対象となる注文金額がありません');
 const percentAmount=Math.floor(baseTotal*adjustments.percentDiscount/100);
 if(adjustments.fixedDiscount>baseTotal-percentAmount)throw new Error('値引き額が割引き後の金額を超えています');
 if(percentAmount>0)items.push({id:'manual-rate-discount',name:'割引き ('+adjustments.percentDiscount+'%)',price:-percentAmount,quantity:1,categoryId:'manual-discount',categoryName:'値引き',isDrink:false,adjustmentType:'rate',discountPercent:adjustments.percentDiscount});
 if(adjustments.fixedDiscount>0)items.push({id:'manual-fixed-discount',name:'値引き',price:-adjustments.fixedDiscount,quantity:1,categoryId:'manual-discount',categoryName:'値引き',isDrink:false,adjustmentType:'fixed'});
 const total=items.reduce((sum,x)=>sum+x.price*x.quantity,0);if(!Number.isSafeInteger(total)||total<0)throw new Error('合計金額を確認してください');
 const signature=v2Hash_(JSON.stringify({items,paidAt:paidAt.toISOString()}));
 const records=v2Rows_('_POS会計記録');let i=records.findIndex(r=>r[0]===requestId),record;
 if(i>=0){record=records[i];if(record[3]!==signature)throw new Error('同じ送信IDで会計内容が異なります');}
 else{
  const day=Utilities.formatDate(paidAt,V2_TZ,'yyyyMMdd'),counter='POS_V2_SEQ_'+day;
  let last=Number(v2Props_().getProperty(counter)||0);
  records.forEach(r=>{const m=String(r[1]).match(/^(\d{8})-(\d{3})$/);if(m&&m[1]===day)last=Math.max(last,Number(m[2]));});
  if(last>=999)throw new Error('当日の注文数が999件に達しました');
  const number=day+'-'+String(last+1).padStart(3,'0');
  const data=JSON.stringify({paidAt:paidAt.toISOString(),items});if(data.length>40000)throw new Error('会計情報が大きすぎます');
  v2Props_().setProperty(counter,String(last+1));record=[requestId,number,paidAt,signature,data,false];v2Append_('_POS会計記録',[record]);i=records.length;SpreadsheetApp.flush();
 }
 if(!v2True_(record[5])){
  const existing=v2Rows_('注文履歴').filter(r=>r[0]===record[1]);
  if(!existing.length){v2Append_('注文履歴',items.map(x=>[record[1],paidAt,x.name,x.price,x.quantity,x.price*x.quantity]));v2Sheet_('注文履歴').getRange(2,2,v2Sheet_('注文履歴').getLastRow()-1,1).setNumberFormat('yyyy/MM/dd HH:mm:ss');SpreadsheetApp.flush();}
  else if(JSON.stringify(existing.map(r=>[String(r[2]),Number(r[3]),Number(r[4])]))!==JSON.stringify(items.map(x=>[x.name,x.price,x.quantity])))throw new Error('保存途中の会計が不一致です。管理者に確認してください');
  v2Sheet_('_POS会計記録').getRange(i+2,6).setValue(true);SpreadsheetApp.flush();
 }
 let warning='';try{v2Rebuild_();}catch(error){warning='売上は保存済みですが、集計シートの更新に失敗しました。商品情報の「集計更新」で再試行してください。';console.error(error);}
 return {orderNumber:record[1],warning};
}
function v2ReadLines_(includeCanceled){
 const snapshots=new Map(),nameSnapshots=new Map();v2Rows_('_POS会計記録').forEach(r=>{if(!r[0])return;const data=JSON.parse(r[4]);data.items.forEach(x=>{snapshots.set(JSON.stringify([r[1],x.name,x.price]),x);nameSnapshots.set(JSON.stringify([r[1],x.name]),x);});});
 const canceled=includeCanceled?new Set():new Set(v2Cancellations_().map(x=>x.orderNumber));
 return v2Rows_('注文履歴').filter(r=>r[0]&&!canceled.has(String(r[0]))).map((r,index)=>{
  const date=r[1] instanceof Date?r[1]:new Date(String(r[1]).replace(' ','T')+'+09:00');
  const price=Number(r[3]),quantity=Number(r[4]);if(!Number.isFinite(date.getTime())||!Number.isSafeInteger(price)||!Number.isSafeInteger(quantity)||quantity<1)throw new Error('注文履歴の日時・単価・数量が不正です（'+(index+2)+'行目）');
  const x=snapshots.get(JSON.stringify([r[0],String(r[2]),price]))||nameSnapshots.get(JSON.stringify([r[0],String(r[2])]))||{id:'legacy:'+r[2],categoryId:'unknown',categoryName:'カテゴリ未設定',isDrink:false};
  const isAdjustment=Boolean(x.adjustmentType)||String(x.categoryName)==='値引き'||String(x.categoryId)==='manual-discount'||price<0;
  return {orderNumber:String(r[0]),timestamp:date.getTime(),datetime:Utilities.formatDate(date,V2_TZ,'yyyy/MM/dd HH:mm:ss'),day:Utilities.formatDate(date,V2_TZ,'yyyy-MM-dd'),hour:Utilities.formatDate(date,V2_TZ,'yyyyMMdd-HH'),name:String(r[2]),price,quantity,subtotal:price*quantity,productId:x.id,categoryId:x.categoryId,categoryName:x.categoryName,isDrink:Boolean(x.isDrink),isAdjustment};
 });
}
function v2History_(p){
 const range=v2Range_(p),query=String(p.query||'').toLowerCase(),groups=new Map(),cancellations=new Map(v2Cancellations_().map(x=>[x.orderNumber,x]));
 v2ReadLines_(true).filter(x=>(!range.from||x.day>=range.from)&&(!range.to||x.day<=range.to)).forEach(x=>{if(!groups.has(x.orderNumber))groups.set(x.orderNumber,{orderNumber:x.orderNumber,datetime:x.datetime,timestamp:x.timestamp,items:[],quantity:0,revenue:0,guests:0,cancellation:cancellations.get(x.orderNumber)||null});const g=groups.get(x.orderNumber);g.items.push(x);if(!x.isAdjustment)g.quantity+=x.quantity;g.revenue+=x.subtotal;g.guests+=x.isDrink?x.quantity:0;});
 const all=Array.from(groups.values()).filter(x=>!query||x.orderNumber.toLowerCase().includes(query)||x.items.some(item=>item.name.toLowerCase().includes(query))).sort((a,b)=>b.timestamp-a.timestamp||b.orderNumber.localeCompare(a.orderNumber));
 const offset=Math.max(0,Math.floor(Number(p.offset)||0)),limit=Math.min(100,Math.max(1,Math.floor(Number(p.limit)||30)));
 return {orders:all.slice(offset,offset+limit),total:all.length,hasMore:offset+limit<all.length};
}
function v2MasterOrder_(){return {products:v2Rows_('商品リスト').filter(r=>r[0]).map(r=>String(r[0])),categories:v2Rows_('商品カテゴリ').filter(r=>r[0]).map(r=>String(r[0]))};}
function v2Rebuild_(){
 const lines=v2ReadLines_(),metrics=POSMetrics.aggregate(lines,{},v2MasterOrder_());
 const raw=v2Rows_('注文履歴');if(raw.length)v2Sheet_('注文履歴').getRange(2,6,raw.length,1).setValues(raw.map(r=>[r[0]?Number(r[3])*Number(r[4]):'']));
 v2Replace_('注文サマリ',metrics.orders.map(x=>[x.orderNumber,x.quantity,x.revenue,x.guests]));
 v2Replace_('商品別出数',metrics.products.map(x=>[x.name,x.quantity,x.revenue,x.quantityShare,x.salesShare]));
 v2Replace_('カテゴリ別出数',metrics.categories.map(x=>[x.name,x.quantity,x.revenue,x.quantityShare,x.salesShare]));
 v2Replace_('時間帯別売上',metrics.hours.map(x=>[x.name,x.revenue,x.salesShare]));
 for(const name of ['商品別出数','カテゴリ別出数']){const sh=v2Sheet_(name);if(sh.getLastRow()>1)sh.getRange(2,4,sh.getLastRow()-1,2).setNumberFormat('0.0%');}
 const hours=v2Sheet_('時間帯別売上');if(hours.getLastRow()>1)hours.getRange(2,3,hours.getLastRow()-1,1).setNumberFormat('0.0%');
}
function setupV2_(){
 v2Lock_(()=>{
  const ss=v2SS_();ss.setSpreadsheetTimeZone(V2_TZ);
  // 既存データを上書きしない。異なる列があれば処理を止める。
  Object.keys(V2_SCHEMA).forEach(name=>{const sh=ss.getSheetByName(name);if(sh&&sh.getLastRow()){if(name==='商品カテゴリ')v2MigrateCategorySheet_(sh);const header=sh.getRange(1,1,1,Math.max(sh.getLastColumn(),V2_SCHEMA[name].length)).getValues()[0];if(JSON.stringify(header)!==JSON.stringify(V2_SCHEMA[name]))throw new Error(name+'は別形式です。既存シートを別名で保存してから実行してください');}});
  Object.keys(V2_SCHEMA).forEach(name=>{let sh=ss.getSheetByName(name);if(!sh)sh=ss.insertSheet(name);if(!sh.getLastRow()){v2Size_(sh,1,V2_SCHEMA[name].length);sh.getRange(1,1,1,V2_SCHEMA[name].length).setValues([V2_SCHEMA[name]]);}sh.setFrozenRows(1);if(name.startsWith('_POS'))sh.hideSheet();});
  const props=v2Props_();if(!props.getProperty('POS_V2_SECRET'))props.setProperty('POS_V2_SECRET',Utilities.getUuid()+Utilities.getUuid());
  console.log('初期設定が完了しました。URLを開くとそのまま利用できます。');
  v2Rebuild_();
 });
}
/** エディタの実行一覧用。既存データは保持します。 */
function setupV2(){ setupV2_(); }
/** 接続先の誤認・旧版のデプロイを調査するための読み取り専用診断。 */
function checkSetDiscountSetup(){
 const ss=v2SS_(),sh=ss.getSheetByName('商品カテゴリ');
 if(!sh)throw new Error('商品カテゴリシートが見つかりません。対象ID='+V2_SHEET_ID);
 const headers=sh.getRange(1,1,1,7).getValues()[0];
 const categoryRows=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,7).getValues():[];
 const flags=categoryRows.filter(r=>r[0]).map(r=>({name:String(r[1]),isDrink:v2True_(r[3]),setTarget:v2True_(r[6])}));
 const result={codeVersion:'2.14.2',spreadsheetId:V2_SHEET_ID,headerG:String(headers[6]||''),flags};
 console.log(JSON.stringify(result));
 if(headers[6]!=='set_target')throw new Error('商品カテゴリG1がset_targetではありません。setupV2を実行してください。対象ID='+V2_SHEET_ID);
 return result;
}


// Cash inspections are immutable snapshots. All API calls run under v2Lock_.
const V2_DENOMS=[10000,5000,2000,1000,500,100,50,10,5,1];
function v2CashEnsure_(){
 const name='在高点検',ss=v2SS_();let sh=ss.getSheetByName(name);
 if(!sh)sh=ss.insertSheet(name);
 if(!sh.getLastRow()){v2Size_(sh,1,V2_SCHEMA[name].length);sh.getRange(1,1,1,V2_SCHEMA[name].length).setValues([V2_SCHEMA[name]]);sh.setFrozenRows(1);}
 return v2Sheet_(name);
}
function v2CashRecord_(r){return {requestId:String(r[0]),day:String(r[1]),checkedAt:new Date(r[2]).toISOString(),opening:Number(r[3]),sales:Number(r[4]),cashIn:Number(r[5]),cashOut:Number(r[6]),actual:Number(r[7]),theoretical:Number(r[8]),difference:Number(r[9]),counts:V2_DENOMS.map((_,i)=>Number(r[10+i])),note:String(r[20]||'')};}
function v2CashSales_(now){
 const day=Utilities.formatDate(now,V2_TZ,'yyyy-MM-dd');
 const lines=v2ReadLines_(true).filter(x=>x.day===day&&x.timestamp<=now.getTime()),refunds=v2Cancellations_().filter(x=>x.day===day&&x.timestamp<=now.getTime());
 return {day,sales:lines.reduce((sum,x)=>sum+x.subtotal,0)-refunds.reduce((sum,x)=>sum+x.amount,0),salesToken:v2Hash_(JSON.stringify({lines,refunds}))};
}
function v2CashStatus_(){
 v2CashEnsure_();const now=new Date(),base=v2CashSales_(now),rows=v2Rows_('在高点検'),records=rows.map(v2CashRecord_).reverse();
 return {...base,asOf:now.toISOString(),last:records.find(x=>x.day===base.day)||null,records:records.slice(0,100)};
}
function v2CashSave_(p){
 v2CashEnsure_();const id=String(p.requestId||'');if(!/^[\w-]{10,120}$/.test(id))throw new Error('点検の送信IDが不正です');
 function money(value){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>100000000)throw new Error('金額は0〜100,000,000円の整数で入力してください');return value;}
 const opening=money(p.opening),cashIn=money(p.cashIn),cashOut=money(p.cashOut);
 if(!Array.isArray(p.counts)||p.counts.length!==10||p.counts.some(x=>!Number.isSafeInteger(x)||x<0||x>100000))throw new Error('各金種の枚数は0〜100,000の整数で入力してください');
 const counts=p.counts.slice(),note=String(p.note||'').trim();if(note.length>500)throw new Error('メモは500文字以内です');if(/^[=+@]/.test(note))throw new Error('メモの先頭に = + @ は使用できません');
 const existing=v2Rows_('在高点検').find(r=>String(r[0])===id);
 if(existing){const record=v2CashRecord_(existing);if(JSON.stringify([record.opening,record.cashIn,record.cashOut,record.counts,record.note,record.day])!==JSON.stringify([opening,cashIn,cashOut,counts,note,p.day]))throw new Error('同じ点検IDで内容が異なります');return record;}
 const now=new Date(),base=v2CashSales_(now);
 if(p.day!==base.day)throw new Error('日付が変わりました。「更新」して点検し直してください');
 if(p.salesToken!==base.salesToken)throw new Error('売上が更新されました。「更新」で最新の理論在高を確認してから保存してください');
 const actual=counts.reduce((sum,n,i)=>sum+n*V2_DENOMS[i],0),theoretical=opening+base.sales+cashIn-cashOut;
 if(theoretical<0)throw new Error('理論在高が負になっています。準備金・入出金を確認してください');
 const row=[id,base.day,now,opening,base.sales,cashIn,cashOut,actual,theoretical,actual-theoretical,...counts,note];
 v2Append_('在高点検',[row]);v2Sheet_('在高点検').getRange(v2Sheet_('在高点検').getLastRow(),3).setNumberFormat('yyyy/MM/dd HH:mm:ss');SpreadsheetApp.flush();return v2CashRecord_(row);
}

function v2ReorderCatalog_(p){
 if(p.kind!=='Category'&&p.kind!=='Product')throw new Error('並べ替えの対象が不正です');
 const catalog=v2Catalog_(),list=p.kind==='Category'?catalog.categories:catalog.products;
 const snapshot=list.map(x=>({id:x.id,revision:x.revision}));
 if(JSON.stringify(p.expectedOrder)!==JSON.stringify(snapshot))throw new Error('他の端末で商品情報や並び順が変更されました。「更新」してから並べ替えてください');
 if(p.id===p.targetId||!list.some(x=>x.id===p.id)||!list.some(x=>x.id===p.targetId))throw new Error('並べ替える項目を確認してください');
 const sheet=p.kind==='Category'?'商品カテゴリ':'商品リスト',rows=v2Rows_(sheet),i=v2Find_(rows,p.id),j=v2Find_(rows,p.targetId);
 if(p.placement!==undefined){
  if(p.placement!=='before'&&p.placement!=='after')throw new Error('移動位置が不正です');
  const ids=list.map(x=>x.id).filter(id=>id!==p.id),target=ids.indexOf(p.targetId);ids.splice(target+(p.placement==='after'?1:0),0,p.id);
  const visible=new Set(ids),byId=new Map(rows.map(r=>[String(r[0]),r]));let next=0;
  rows.forEach((r,index)=>{if(visible.has(String(r[0])))rows[index]=byId.get(ids[next++]);});
 }else [rows[i],rows[j]]=[rows[j],rows[i]];
 v2Replace_(sheet,rows);return v2Catalog_();
}

function v2SetSoldOut_(p){
 if(typeof p.soldOut!=='boolean')throw new Error('販売状態を確認してください');
 const rows=v2Rows_('商品リスト'),i=v2Find_(rows,p.id);v2Revision_(rows[i],p.revision);
 if(!v2True_(rows[i][4]))throw new Error('削除済みです');
 v2Props_().setProperty('POS_V2_SOLD_OUT_'+p.id,p.soldOut?'1':'0');
 rows[i][5]=Number(rows[i][5])+1;v2Replace_('商品リスト',rows);return v2Catalog_();
}
function v2Cancellations_(){
 const name='会計取消',ss=v2SS_();let sh=ss.getSheetByName(name);
 if(!sh)sh=ss.insertSheet(name);
 if(!sh.getLastRow()){sh.getRange(1,1,1,V2_SCHEMA[name].length).setValues([V2_SCHEMA[name]]);sh.setFrozenRows(1);}
 return v2Rows_(name).filter(r=>r[0]).map(r=>{const date=new Date(r[2]);return {requestId:String(r[0]),orderNumber:String(r[1]),timestamp:date.getTime(),datetime:Utilities.formatDate(date,V2_TZ,'yyyy/MM/dd HH:mm:ss'),day:Utilities.formatDate(date,V2_TZ,'yyyy-MM-dd'),amount:Number(r[3]),reason:String(r[4]||'')};});
}
function v2CancelSale_(p){
 if(!/^[\w-]{10,120}$/.test(String(p.requestId||'')))throw new Error('送信IDが不正です');
 const records=v2Cancellations_(),existing=records.find(x=>x.orderNumber===String(p.orderNumber));
 if(existing)return {cancellation:existing,alreadyCanceled:true};
 if(records.some(x=>x.requestId===p.requestId))throw new Error('同じ送信IDで別の会計を取り消すことはできません');
 const lines=v2ReadLines_(true).filter(x=>x.orderNumber===String(p.orderNumber));
 if(!lines.length)throw new Error('会計が見つかりません');
 const pending=v2Rows_('_POS会計記録').find(r=>String(r[1])===String(p.orderNumber));
 if(pending&&!v2True_(pending[5]))throw new Error('会計の保存が未完了です。未送信会計を再送してから取り消してください');
 const amount=lines.reduce((sum,x)=>sum+x.subtotal,0),reason=String(p.reason||'').trim();
 if(!Number.isSafeInteger(amount)||amount<0||amount!==p.amount)throw new Error('会計金額が変わりました。履歴を更新してください');
 if(!reason||reason.length>200||/^[=+@]/.test(reason))throw new Error('取消理由は1〜200文字で入力してください（先頭の = + @ は使用不可）');
 if(amount>0&&p.confirmRefund!==true)throw new Error('返金済みであることを確認してください');
 v2Append_('会計取消',[[p.requestId,String(p.orderNumber),new Date(),amount,reason]]);
 const result={cancellation:v2Cancellations_().find(x=>x.orderNumber===String(p.orderNumber)),alreadyCanceled:false};
 try{v2Rebuild_();}catch(error){result.warning='取消は保存済みです。集計シートの更新に失敗しました。';}
 return result;
}
function v2Dashboard_(p){
 const range=v2Range_(p),within=x=>(!range.from||x.day>=range.from)&&(!range.to||x.day<=range.to);
 const lines=v2ReadLines_().filter(within),cancellations=v2Cancellations_().filter(within),m=POSMetrics.aggregate(lines,range,v2MasterOrder_());
 m.overview.cancelledCount=cancellations.length;m.overview.cancelledTotal=cancellations.reduce((s,x)=>s+x.amount,0);
 const days=new Map();function day(key){if(!days.has(key))days.set(key,{day:key,revenue:0,orders:0,guests:0,quantity:0,cancelledCount:0,cancelledTotal:0});return days.get(key);}
 const orderDays=new Map(lines.map(x=>[x.orderNumber,x.day]));
 m.orders.forEach(o=>{const d=day(orderDays.get(o.orderNumber));d.revenue+=o.revenue;d.orders++;d.guests+=o.guests;d.quantity+=o.quantity;});
 cancellations.forEach(x=>{const d=day(x.day);d.cancelledCount++;d.cancelledTotal+=x.amount;});
 m.reportRows=Array.from(days.values()).sort((a,b)=>a.day.localeCompare(b.day));return m;
}
