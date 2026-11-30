(function(){
'use strict';
const SHOP='1aI7NLHE4Z8Wn9ck_PB8aRvvXM7KuWuY_THWfRs0Gi_Q';
const KEY='pos_v2_'+SHOP,ENDPOINT=KEY+'_endpoint';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const native=Boolean(window.google&&google.script&&google.script.run);
const yen=n=>'¥'+Math.round(n).toLocaleString('ja-JP');
const num=n=>Number(n).toLocaleString('ja-JP');
const pct=n=>(n*100).toFixed(1)+'%';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function node(tag,props,children){const e=document.createElement(tag);Object.entries(props||{}).forEach(([k,v])=>{if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k==='onClick')e.addEventListener('click',v);else if(k==='style')Object.assign(e.style,v);else if(k==='dataset')Object.assign(e.dataset,v);else if(k in e)e[k]=v;else e.setAttribute(k,v);});(Array.isArray(children)?children:children?[children]:[]).forEach(c=>e.append(typeof c==='string'?document.createTextNode(c):c));return e;}
const sidebarKey=KEY+'_sidebar_collapsed';
function setSidebarCollapsed(collapsed){
 $('#app').classList.toggle('sidebar-collapsed',collapsed);
 const toggle=$('#sidebarToggle'),label=collapsed?'メニューを展開':'メニューを最小化';
 toggle.textContent=collapsed?'>>>':'<<<';toggle.setAttribute('aria-expanded',String(!collapsed));toggle.setAttribute('aria-label',label);toggle.title=label;
}
$$('.nav-item').forEach(button=>{const label=button.querySelector('b').textContent;button.setAttribute('aria-label',label);button.title=label;});
try{setSidebarCollapsed(localStorage.getItem(sidebarKey)==='1');}catch{setSidebarCollapsed(false);}
$('#sidebarToggle').addEventListener('click',()=>{
 const collapsed=!$('#app').classList.contains('sidebar-collapsed');setSidebarCollapsed(collapsed);
 try{localStorage.setItem(sidebarKey,collapsed?'1':'0');}catch{}
});
function empty(title,text){return node('div',{class:'empty-state'},[node('strong',{text:title}),node('span',{text:text||''})]);}
function toast(message,error){const e=node('div',{class:'toast'+(error?' error-toast':''),text:message});$('#toasts').replaceChildren(e);setTimeout(()=>e.remove(),error?11000:4500);}
function message(error){return error&&error.message?error.message:String(error);}
function dialog(id){const e=$('#'+id);if(!e.open)e.showModal();}
function close(id){$('#'+id).close();}
let state={page:'register',catalog:{categories:[],products:[]},cart:[],pending:[],adjustments:{fixedDiscount:0,percentDiscount:0},filterCategory:'',report:'overview',metrics:null,periodLabel:'',history:[],historyTotal:0,historyMore:false};
const configuredEndpoint=String(window.POS_V2_CONFIG?.gasWebAppUrl||'').trim();
let endpoint=configuredEndpoint,retryPromise=null,editContext=null,confirmResolve=null,checkoutBusy=false,completedId='',historyGeneration=0,dashboardGeneration=0;
let storageReady=true;
function blankAdjustments(){return {fixedDiscount:0,percentDiscount:0};}
function normalizeAdjustments(value){
 const fixed=Number(value&&value.fixedDiscount),percent=Number(value&&value.percentDiscount);
 return {fixedDiscount:Number.isSafeInteger(fixed)&&fixed>0?fixed:0,percentDiscount:Number.isSafeInteger(percent)&&percent>0?Math.min(percent,100):0};
}
try{
 const raw=localStorage.getItem(KEY);if(raw){const value=JSON.parse(raw);if(!Array.isArray(value.cart)||!Array.isArray(value.pending))throw new Error('端末データの形式が不正です');state.cart=value.cart;state.pending=value.pending;}
 endpoint=configuredEndpoint||localStorage.getItem(ENDPOINT)||'';
}catch(error){storageReady=false;$('#connectionError').textContent='端末の保存データを読めません。サイトデータを削除せず、管理者に確認してください。';}
function persist(cart,pending){
 localStorage.setItem(KEY,JSON.stringify({cart,pending}));state.cart=cart;state.pending=pending;
}
function updateCart(cart){try{persist(cart,state.pending);renderCart();if($('#paymentDialog').open)updatePayment();}catch(error){toast('端末に保存できません。空き容量・ブラウザ設定を確認してください。',true);}}
function transport(action,payload){
 if(native)return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('60秒以内に応答を確認できませんでした。')),60000);
  google.script.run.withSuccessHandler(result=>{clearTimeout(timer);resolve(result);}).withFailureHandler(error=>{clearTimeout(timer);reject(new Error(error.message||String(error)));}).apiV2(action,payload);
 });
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint))return Promise.reject(new Error('接続先にGASの /exec URLを設定してください。'));
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),60000),form=new FormData();
 form.append('action',action);form.append('payload',JSON.stringify(payload||{}));
 return fetch(endpoint,{method:'POST',body:form,signal:controller.signal}).then(async response=>{if(!response.ok)throw new Error('HTTP '+response.status);try{return await response.json();}catch{throw new Error('GASからJSONを取得できません。公開設定・デプロイURLを確認してください。');}}).catch(error=>{if(error.name==='AbortError')throw new Error('60秒以内に応答を確認できませんでした。');if(error.message==='Failed to fetch')throw new Error('GASへ接続できません。通信・公開設定・URLを確認してください。');throw error;}).finally(()=>clearTimeout(timer));
}
async function api(action,payload){
 let result=await transport(action,payload);
 // GAS's native transport can return a JSON string; tolerate this rather than
 // treating a successful request as an invalid response.
 if(typeof result==='string'){
  try{result=JSON.parse(result);}catch{throw new Error('GASの応答がJSON形式ではありません。接続先URLと公開設定を確認してください。');}
 }
 if(result&&result.success===true&&result.data!==undefined&&result.data!==null)return result.data;
 if(result&&result.success===false)throw new Error(result.error||result.message||'GAS側で処理に失敗しました。Apps Scriptの実行ログを確認してください。');
 // A small number of legacy deployments send dashboard data without the API envelope.
 if(action==='dashboard'&&result&&typeof result==='object'){
  if(result.overview&&Array.isArray(result.products))return result;
  if(result.data&&result.data.overview&&Array.isArray(result.data.products))return result.data;
 }
 const detail=result&&typeof result==='object'&&typeof result.message==='string'?result.message:'';
 throw new Error(detail||'GASから「'+action+'」の正しい応答を受信できませんでした。付属のCode.gs・Metrics.gsを更新し、ウェブアプリを新バージョンで再デプロイしてください。');
}
function openConnection(error){if(configuredEndpoint){toast((error||'接続できません。')+' 接続先は public/config.js を確認してください。',true);return;}$('#endpoint').value=endpoint;$('#connectionError').textContent=error||'';dialog('connectionDialog');}
$('#connectionButton').hidden=native||Boolean(configuredEndpoint);
$('#connectionButton').addEventListener('click',()=>openConnection());
$('#connectionForm').addEventListener('submit',async e=>{
 e.preventDefault();const button=$('#connectionSubmit');button.disabled=true;$('#connectionError').textContent='';
 try{
  const value=$('#endpoint').value.trim();if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(value))throw new Error('GASウェブアプリの /exec URLを入力してください。');
  endpoint=value;localStorage.setItem(ENDPOINT,endpoint);await refreshCatalog();close('connectionDialog');renderCart();renderPending();void retryPending();
 }catch(error){$('#connectionError').textContent=message(error);}finally{button.disabled=false;}
});
$$('[data-close]').forEach(button=>button.addEventListener('click',()=>close(button.dataset.close)));
$$('[data-page]').forEach(button=>button.addEventListener('click',()=>navigate(button.dataset.page)));
function navigate(page){state.page=page;$$('.view').forEach(e=>e.hidden=e.id!=='view-'+page);$$('[data-page]').forEach(e=>e.classList.toggle('active',e.dataset.page===page));if(page==='history')void loadHistory(true);if(page==='catalog')renderManagers();if(page==='cash')void loadCash();if(page==='dashboard')void loadDashboard();}
const SET_BACKEND_WARNING='接続先GASがセット割引に非対応です。ZIP付属の新しいCode.gsをGASに貼り替え、setupV2の実行とウェブアプリの新バージョンへの更新を行ってください。';
const METRICS_BACKEND_WARNING='GASの集計処理が旧版です。商品・カテゴリの出数から値引き・割引きを除外するため、v2.14.2のCode.gsとMetrics.gsを更新し、新バージョンとしてデプロイしてください。';
function supportsSetDiscount(){return state.catalog?.features?.setDiscount===true&&state.catalog.categories.every(c=>typeof c.setTarget==='boolean');}
async function refreshCatalog(){
 try{
  const data=await api('bootstrap',{});state.catalog=data;renderMenu();renderManagers();
  if(!supportsSetDiscount()){
   $('#connectionState').textContent='GAS旧版（セット割引は使用不可）';
   toast(SET_BACKEND_WARNING,true);
  }else if(data.features?.discountsExcludedFromCounts!==true){
   $('#connectionState').textContent='GAS旧版（出数集計が未更新）';
   toast(METRICS_BACKEND_WARNING,true);
  }else $('#connectionState').textContent='接続済み / セット割引・出数集計対応';
  return data;
 }
 catch(error){$('#connectionState').textContent='接続を確認';toast(message(error),true);throw error;}
}
$('#reloadCatalog').addEventListener('click',()=>void refreshCatalog().catch(()=>{}));$('#catalogRefresh').addEventListener('click',()=>void refreshCatalog().catch(()=>{}));
$('#menuSearch').addEventListener('input',renderMenu);
function categoryTextColor(color){
 const hex=String(color||'').replace('#','');if(!/^[0-9a-f]{6}$/i.test(hex))return '#171717';
 const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?'#171717':'#ffffff';
}
function categoryFor(id){return state.catalog.categories.find(c=>c.id===id);}
function isLegacyRateKey(item){
 const categoryName=item.categoryName||categoryFor(item.categoryId)?.name;
 return categoryName==='値引き'&&item.price===0&&/^([1-9]\d?|100)\s*[%％]\s*引き$/.test(item.name);
}
function renderMenu(){
 if(state.filterCategory&&!categoryFor(state.filterCategory))state.filterCategory='';
 const tabs=$('#categoryTabs');tabs.replaceChildren();
 function tab(id,label){const b=node('button',{class:'chip'+(state.filterCategory===id?' active':''),text:label,onClick:()=>{state.filterCategory=id;renderMenu();}});tabs.append(b);}
 tab('','すべて');state.catalog.categories.forEach(c=>tab(c.id,c.name));
 const query=$('#menuSearch').value.trim().toLocaleLowerCase(),panel=$('#menuPanel');panel.replaceChildren();let count=0;
 state.catalog.categories.filter(c=>!state.filterCategory||c.id===state.filterCategory).forEach(category=>{
  const products=state.catalog.products.filter(p=>p.categoryId===category.id&&!isLegacyRateKey(p)&&(!query||p.name.toLocaleLowerCase().includes(query)));
  if(!products.length)return;const section=node('section',{class:'menu-section'}),title=node('h2',{class:'menu-section-title',text:category.name,style:{backgroundColor:category.color,color:categoryTextColor(category.color)}}),grid=node('div',{class:'menu-products'});
  products.forEach(product=>{count++;grid.append(node('button',{class:'product-card'+(product.soldOut?' sold-out':''),disabled:product.soldOut,dataset:{productId:product.id},onClick:()=>addProduct(product)},[node('span',{class:'product-name',text:product.name}),...(product.soldOut?[node('span',{class:'sold-out-label',text:'売切'})]:[])]));});section.append(title,grid);panel.append(section);
 });
 if(!count)panel.append(empty(state.catalog.products.length?'該当する商品がありません':'商品がまだありません',''));
}
function addProduct(product){
 if(product.soldOut)return;
 const cart=state.cart.map(x=>({...x}));
 const existing=cart.find(x=>x.id===product.id);
 if(cart.some(x=>x.id!==product.id&&x.name===product.name)){toast('同名の別商品が入力中です。先に現在の会計を完了するか、入力をクリアしてください。',true);return;}
 if(existing){if(existing.quote!==product.quote){toast('この商品は会計入力後に変更されています。先に現在の会計を完了するか、入力をクリアしてください。',true);return;}if(existing.quantity>=999){toast('数量の上限は999です',true);return;}existing.quantity++;}
 else {const category=categoryFor(product.categoryId);cart.push({...product,quantity:1,categoryName:category.name,isDrink:category.isDrink,setTarget:category.setTarget});}
 updateCart(cart);
}
function cartTotals(){
 const raw=state.cart.reduce((a,x)=>({quantity:a.quantity+x.quantity,originalTotal:a.originalTotal+x.price*x.quantity,guests:a.guests+(x.isDrink?x.quantity:0)}),{quantity:0,originalTotal:0,guests:0});
 const drinks=state.cart.filter(x=>x.setTarget===true&&x.isDrink===true&&x.price>0)
   .reduce((n,x)=>n+x.quantity,0);
 const foods=state.cart.filter(x=>x.setTarget===true&&x.isDrink===false&&x.price>=100)
   .reduce((n,x)=>n+x.quantity,0);
 let remaining=Math.min(drinks,foods);
 const setApplied={};
 state.cart.forEach(x=>{if(x.setTarget===true&&x.isDrink===false&&x.price>=100){const count=Math.min(remaining,x.quantity);if(count)setApplied[x.id]=count;remaining-=count;}});
 const setCount=Math.min(drinks,foods),setDiscount=setCount*100;
 const baseTotal=raw.originalTotal-setDiscount;
 const saved=normalizeAdjustments(state.adjustments);
 // Existing manual discounts remain payment-only: percentage first, fixed amount second.
 const percentRate=saved.percentDiscount;
 const percentDiscount=Math.floor(Math.max(0,baseTotal)*percentRate/100);
 const fixedDiscount=saved.fixedDiscount;
 const total=baseTotal-percentDiscount-fixedDiscount;
 return {...raw,baseTotal,setCount,setDiscount,setApplied,fixedDiscount,percentRate,percentDiscount,discountTotal:fixedDiscount+percentDiscount,total,legacyRateKey:state.cart.some(isLegacyRateKey)};
}
function renderCart(){
 const list=$('#orderItems');list.replaceChildren();
 const totals=cartTotals();
 state.cart.forEach(item=>{
  function change(delta){const cart=state.cart.map(x=>({...x}));const i=cart.findIndex(x=>x.id===item.id);cart[i].quantity+=delta;if(cart[i].quantity<=0)cart.splice(i,1);else if(cart[i].quantity>999)return;updateCart(cart);}
  const controls=node('div',{class:'quantity-control'},[node('button',{text:'−','aria-label':item.name+'を1点減らす',onClick:()=>change(-1)}),node('span',{text:String(item.quantity)}),node('button',{text:'＋','aria-label':item.name+'を1点増やす',onClick:()=>change(1)})]);
  const applied=totals.setApplied[item.id]||0,eligibleFood=item.setTarget===true&&item.isDrink===false;
  const name=node('span',{class:'cart-line-name'},[node('span',{text:item.name})]);
  if(eligibleFood)name.append(node('span',{class:'cart-set-badge',text:'セット対象'+(applied>0&&applied<item.quantity?' '+applied+'点':'' )}));
  const amount=item.price*item.quantity-applied*100;
  const unit=isLegacyRateKey(item)?'旧割引キーです。−で削除し会計画面で割引きを入力':applied===item.quantity&&applied>0?'セット価格 '+yen(item.price-100)+' / 点':applied>0?'セット '+applied+'点 × '+yen(item.price-100)+' ／ 通常 '+(item.quantity-applied)+'点 × '+yen(item.price):yen(item.price)+' / 点';
  list.append(node('div',{class:'cart-line'},[node('div',{class:'cart-line-top'},[name,node('span',{class:'cart-line-price',text:yen(amount)})]),node('div',{class:'cart-line-bottom'},[node('span',{class:'cart-line-unit',text:unit}),controls])]));
 });
 $('#cartQuantity').textContent=totals.quantity+'点'+(totals.setCount?' / セット '+totals.setCount+'組':'' );$('#cartGuests').textContent='ドリンク '+totals.guests+'点';$('#cartTotal').textContent=yen(totals.baseTotal);$('#payButton').disabled=!state.cart.length||totals.baseTotal<0||totals.legacyRateKey||!storageReady;
}
function ask(title,text,buttonText){$('#confirmTitle').textContent=title;$('#confirmText').textContent=text;$('#confirmYes').textContent=buttonText||'削除する';dialog('confirmDialog');return new Promise(resolve=>{confirmResolve=resolve;});}
$('#confirmNo').addEventListener('click',()=>{close('confirmDialog');if(confirmResolve)confirmResolve(false);confirmResolve=null;});$('#confirmYes').addEventListener('click',()=>{close('confirmDialog');if(confirmResolve)confirmResolve(true);confirmResolve=null;});$('#confirmDialog').addEventListener('cancel',()=>{if(confirmResolve)confirmResolve(false);confirmResolve=null;});
$('#clearCart').addEventListener('click',()=>{if(state.cart.length)try{persist([],state.pending);state.adjustments=blankAdjustments();renderCart();}catch(error){toast('端末に保存できません。空き容量・ブラウザ設定を確認してください。',true);}});
function renderPaymentTools(){
 const totals=cartTotals();
 $('#paymentSubtotal').textContent=yen(totals.baseTotal);
 $('#paymentRateAmount').textContent=totals.percentDiscount?'-'+yen(totals.percentDiscount):yen(0);
 $('#paymentFixedAmount').textContent=totals.fixedDiscount?'-'+yen(totals.fixedDiscount):yen(0);
 $('#paymentTotal').textContent=yen(totals.total);
 $('#fixedDiscountLabel').textContent=totals.fixedDiscount?yen(totals.fixedDiscount):'なし';
 $('#rateDiscountLabel').textContent=totals.percentRate?totals.percentRate+'%':'なし';
}
function exitPayment(){
 state.adjustments=blankAdjustments();
 close('paymentDialog');
 renderCart();
}
$('#paymentBack').addEventListener('click',exitPayment);
$('#paymentDialog').addEventListener('cancel',event=>{event.preventDefault();exitPayment();});
$('#payButton').addEventListener('click',()=>{
 const totals=cartTotals();if(!state.cart.length||totals.baseTotal<0||totals.legacyRateKey)return;
 if(!supportsSetDiscount()){toast(SET_BACKEND_WARNING,true);return;}
 state.adjustments=blankAdjustments(); // Each payment starts with no adjustments.
 $('#receivedAmount').value='0';$('#paymentError').textContent='';updatePayment();dialog('paymentDialog');
});
function cash(){const raw=$('#receivedAmount').value.trim();return /^\d{1,9}$/.test(raw)?Number(raw):NaN;}
function updatePayment(){const received=cash(),totals=cartTotals(),due=totals.total,ok=Number.isFinite(received)&&received>=due&&state.cart.length>0&&due>=0;renderPaymentTools();$('#checkoutButton').disabled=!ok||checkoutBusy;}
$('#receivedAmount').addEventListener('input',updatePayment);
$$('[data-cash]').forEach(b=>b.addEventListener('click',()=>{$('#receivedAmount').value=b.dataset.cash==='exact'?String(cartTotals().total):b.dataset.cash;updatePayment();}));
['7','8','9','4','5','6','1','2','3','C','0','00'].forEach(key=>$('#cashKeypad').append(node('button',{text:key,onClick:()=>{const input=$('#receivedAmount');if(key==='C')input.value='0';else input.value=(input.value+key).replace(/^0+(?=\d)/,'').slice(0,9);updatePayment();}})));
let discountInput={kind:'fixed',value:'0'};
function renderDiscountDialog(){
 const totals=cartTotals(),fixed=discountInput.kind==='fixed';
 $('#discountDialogTitle').textContent=fixed?'値引き額を入力':'割引き率を入力';
 $('#discountDialogLead').textContent=fixed?'値引き額':'割引き率';
 $('#discountPrefix').textContent=fixed?'¥':'';
 $('#discountSuffix').textContent=fixed?'':'%';
 $('#discountHint').textContent=fixed?('0〜'+num(Math.max(0,totals.baseTotal-totals.percentDiscount))+'円。0で解除します。'):'0〜100%。0で解除します。';
 $('#discountValue').textContent=discountInput.value;
 $('#discountError').textContent='';
}
function openDiscount(kind){discountInput={kind,value:'0'};close('paymentDialog');renderDiscountDialog();dialog('discountDialog');}
$('#openFixedDiscount').addEventListener('click',()=>openDiscount('fixed'));
$('#openRateDiscount').addEventListener('click',()=>openDiscount('rate'));
['7','8','9','4','5','6','1','2','3','C','0','00'].forEach(key=>$('#discountKeypad').append(node('button',{text:key,onClick:()=>{if(key==='C')discountInput.value='0';else{const limit=discountInput.kind==='fixed'?9:3;discountInput.value=(discountInput.value+key).replace(/^0+(?=\d)/,'').slice(0,limit);}$('#discountValue').textContent=discountInput.value;$('#discountError').textContent='';}})));
function backToPayment(){close('discountDialog');dialog('paymentDialog');updatePayment();}
$('#discountCancel').addEventListener('click',backToPayment);
$('#discountDialog').addEventListener('cancel',event=>{event.preventDefault();backToPayment();});
$('#discountConfirm').addEventListener('click',()=>{
 const totals=cartTotals(),value=Number(discountInput.value||'0');if(!Number.isSafeInteger(value)||value<0){$('#discountError').textContent='数値を入力してください。';return;}
 const next=normalizeAdjustments(state.adjustments);
 if(discountInput.kind==='fixed'){
  const maximum=totals.baseTotal-totals.percentDiscount;
  if(value>maximum){$('#discountError').textContent='値引き額は割引き適用後の金額以下にしてください。';return;}
  next.fixedDiscount=value;
 }else{
  if(value>100){$('#discountError').textContent='割引き率は100%以下にしてください。';return;}
  if(value>0&&totals.baseTotal<=0){$('#discountError').textContent='割引き対象となる小計がありません。';return;}
  const afterRate=totals.baseTotal-Math.floor(totals.baseTotal*value/100);
  if(next.fixedDiscount>afterRate){$('#discountError').textContent='値引き額が割引き後の金額を超えます。先に値引き額を変更してください。';return;}
  next.percentDiscount=value;
 }
 state.adjustments=next;
 backToPayment();
});
$('#checkoutButton').addEventListener('click',()=>{
 if(checkoutBusy||!state.cart.length||cartTotals().total<0||!Number.isFinite(cash())||cash()<cartTotals().total)return;checkoutBusy=true;updatePayment();
 if(!supportsSetDiscount()){toast(SET_BACKEND_WARNING,true);return;}
 const totals=cartTotals(),change=cash()-totals.total,requestId=window.crypto&&crypto.randomUUID?crypto.randomUUID():'sale-'+Date.now()+'-'+Math.random().toString(36).slice(2);
 const payload={requestId,paidAt:new Date().toISOString(),items:state.cart.map(x=>({quote:x.quote,quantity:x.quantity})),adjustments:{fixedDiscount:totals.fixedDiscount,percentDiscount:totals.percentRate}};
 const names=state.cart.map(x=>x.name+' ×'+x.quantity);if(totals.fixedDiscount>0)names.push('値引き -'+yen(totals.fixedDiscount).slice(1));if(totals.percentRate>0)names.push('割引き '+totals.percentRate+'%');
 const pending={payload,total:totals.total,quantity:totals.quantity,guests:totals.guests,names:names.join('、'),lastError:''};
 try{persist([],state.pending.concat([pending]));state.adjustments=blankAdjustments();}
 catch(error){$('#paymentError').textContent='端末に会計を保存できません。ブラウザ設定・空き容量を確認してください。';checkoutBusy=false;updatePayment();return;}
 completedId=requestId;$('#completedChange').textContent='お釣り '+yen(change);$('#completedNumber').textContent='保存確認待ち';$('#completedNote').textContent='この端末に保存済みです。サーバーの保存を確認しています。';close('paymentDialog');dialog('completionDialog');renderCart();renderPending();checkoutBusy=false;void retryPending();
});
function renderPending(){
 $('#pendingOpen').hidden=!state.pending.length;$('#pendingCount').textContent=String(state.pending.length);const list=$('#pendingList');list.replaceChildren();
 state.pending.forEach(entry=>{const block=node('div',{class:'pending-entry'},[node('strong',{text:yen(entry.total)+' / '+entry.quantity+'点'}),node('p',{text:new Date(entry.payload.paidAt).toLocaleString('ja-JP')+'　'+entry.names})]);if(entry.lastError)block.append(node('p',{class:'pending-error',text:'原因：'+entry.lastError}));list.append(block);});
 if(!state.pending.length)list.append(empty('すべて保存済みです'));$('#retryPending').disabled=Boolean(retryPromise)||!state.pending.length;$('#retryPending').textContent=retryPromise?'送信中…':'再送する';
}
function retryPending(){
 if(retryPromise)return retryPromise;if(!state.pending.length)return Promise.resolve();
 if(!supportsSetDiscount()){toast(SET_BACKEND_WARNING,true);return Promise.resolve();}
 retryPromise=Promise.resolve().then(async()=>{
  const tried=new Set();while(true){const entry=state.pending.find(x=>!tried.has(x.payload.requestId));if(!entry)break;tried.add(entry.payload.requestId);
   try{const result=await api('checkout',entry.payload);const remaining=state.pending.filter(x=>x.payload.requestId!==entry.payload.requestId);persist(state.cart,remaining);if(completedId===entry.payload.requestId){$('#completedNumber').textContent=result.orderNumber;$('#completedNote').textContent=result.warning||'保存が完了しました。';}if(result.warning)toast(result.warning,true);}
   catch(error){const updated=state.pending.map(x=>x.payload.requestId===entry.payload.requestId?{...x,lastError:message(error)}:x);try{persist(state.cart,updated);}catch{}if(completedId===entry.payload.requestId)$('#completedNote').textContent='保存確認待ち：'+message(error);toast('会計を保留しています：'+message(error),true);}
   renderPending();
  }
 }).finally(()=>{retryPromise=null;renderPending();});renderPending();return retryPromise;
}
$('#pendingOpen').addEventListener('click',()=>{renderPending();dialog('pendingDialog');});$('#retryPending').addEventListener('click',()=>void retryPending());window.addEventListener('online',()=>{void retryPending();});
function table(headers,rows){const t=node('table'),head=node('thead'),tr=node('tr');headers.forEach((h,i)=>tr.append(node('th',{class:i?'numeric':'',text:h})));head.append(tr);const body=node('tbody');rows.forEach(row=>{const r=node('tr');row.forEach((cell,i)=>r.append(node('td',{class:i?'numeric':'name-cell'},cell instanceof Node?[cell]:[String(cell)])));body.append(r);});t.append(head,body);return node('div',{class:'table-wrap'},[t]);}
let reorderBusy=false;
let catalogDrag=null;
function dragGrip(kind,entity){
 const button=node('button',{type:'button',class:'drag-grip',text:'≡',title:'ドラッグして移動','aria-label':entity.name+'をドラッグして移動',disabled:reorderBusy});
 button.addEventListener('pointerdown',event=>{
  if(event.button!==0||reorderBusy||catalogDrag)return;
  const row=button.closest('[data-order-id]');if(!row)return;
  event.preventDefault();button.setPointerCapture(event.pointerId);
  const drag={id:event.pointerId,kind,entity,row,button,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,active:false,target:null,placement:null,frame:null,ghost:null};catalogDrag=drag;
  function clearMark(){document.querySelectorAll('.drop-before,.drop-after').forEach(el=>el.classList.remove('drop-before','drop-after'));}
  function mark(){
   clearMark();drag.target=null;
   const container=kind==='Category'?$('#categoryManagerList'):$('#productManagerList'),bounds=container.getBoundingClientRect();
   const viewport=$('#view-catalog').getBoundingClientRect();if(drag.x<bounds.left-30||drag.x>bounds.right+30||drag.y<viewport.top||drag.y>viewport.bottom)return;
   const rows=Array.from(container.querySelectorAll('[data-order-id]')).filter(el=>el!==row);if(!rows.length)return;
   const target=rows.reduce((a,b)=>Math.abs(drag.y-(a.getBoundingClientRect().top+a.getBoundingClientRect().height/2))<=Math.abs(drag.y-(b.getBoundingClientRect().top+b.getBoundingClientRect().height/2))?a:b);
   const r=target.getBoundingClientRect();drag.placement=drag.y<r.top+r.height/2?'before':'after';drag.target=target;target.classList.add('drop-'+drag.placement);
  }
  function tick(){
   if(catalogDrag!==drag||!drag.active)return;
   const view=$('#view-catalog'),r=view.getBoundingClientRect();
   if(drag.y<r.top+60)view.scrollTop-=12;else if(drag.y>r.bottom-60)view.scrollTop+=12;
   mark();drag.frame=requestAnimationFrame(tick);
  }
  function move(e){if(e.pointerId!==drag.id)return;e.preventDefault();drag.x=e.clientX;drag.y=e.clientY;
   if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>6){drag.active=true;row.classList.add('drag-source');document.body.classList.add('catalog-dragging');drag.ghost=node('div',{class:'drag-preview',text:entity.name});document.body.append(drag.ghost);tick();}
   if(drag.ghost){drag.ghost.style.left=Math.min(Math.max(8,drag.x+12),Math.max(8,innerWidth-220))+'px';drag.ghost.style.top=Math.max(8,Math.min(drag.y+12,innerHeight-55))+'px';}
  }
  function end(e){if(e.pointerId!==undefined&&e.pointerId!==drag.id)return;const target=drag.target,placement=drag.placement,drop=e.type==='pointerup'&&drag.active&&target;
   catalogDrag=null;cancelAnimationFrame(drag.frame);clearMark();row.classList.remove('drag-source');document.body.classList.remove('catalog-dragging');drag.ghost?.remove();
   button.removeEventListener('pointermove',move);button.removeEventListener('pointerup',end);button.removeEventListener('pointercancel',end);button.removeEventListener('lostpointercapture',end);window.removeEventListener('keydown',escape);
   if(button.hasPointerCapture(drag.id))button.releasePointerCapture(drag.id);
   if(drop){const list=kind==='Category'?state.catalog.categories:state.catalog.products;void moveCatalog(kind,entity,list.find(x=>x.id===target.dataset.orderId),placement);}
  }
  function escape(e){if(e.key==='Escape')end({type:'cancel'});}
  button.addEventListener('pointermove',move);button.addEventListener('pointerup',end);button.addEventListener('pointercancel',end);button.addEventListener('lostpointercapture',end);window.addEventListener('keydown',escape);
 });return button;
}
function orderButtons(kind,entity,visible){
 const grip=dragGrip(kind,entity);
 grip.addEventListener('keydown',event=>{
  if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
  event.preventDefault();const index=visible.findIndex(x=>x.id===entity.id),delta=event.key==='ArrowUp'?-1:1;
  const target=visible[index+delta];if(target)void moveCatalog(kind,entity,target,delta<0?'before':'after');
 });
 return node('span',{class:'order-controls'},[grip]);
}
async function moveCatalog(kind,entity,target,placement){
 if(reorderBusy||!target)return;const list=kind==='Category'?state.catalog.categories:state.catalog.products;
 const payload={kind,id:entity.id,targetId:target.id,...(placement?{placement}:{}),expectedOrder:list.map(x=>({id:x.id,revision:x.revision}))};
 reorderBusy=true;$('#view-catalog').classList.add('busy');
 try{state.catalog=await api('reorderCatalog',payload);renderMenu();renderManagers();toast('並び順を保存しました。');}
 catch(error){toast(message(error),true);}
 finally{reorderBusy=false;$('#view-catalog').classList.remove('busy');renderManagers();}
}
function renderManagers(){
 const categoryList=$('#categoryManagerList');categoryList.replaceChildren();state.catalog.categories.forEach(c=>{
  const name=node('div',{class:'category-name-line'},[node('span',{class:'category-entry-name',text:c.name})]);if(c.isDrink)name.append(node('span',{class:'drink-indicator',title:'客数に含めるカテゴリ',role:'img','aria-label':'客数に含めるカテゴリ'}));
  if(c.setTarget)name.append(node('span',{class:'category-set-label',text:c.isDrink?'セット対象・ドリンク':'セット対象・フード'}));
  categoryList.append(node('div',{class:'category-entry',dataset:{orderId:c.id}},[orderButtons('Category',c,state.catalog.categories),node('div',{class:'category-entry-main'},[node('span',{class:'category-band',style:{backgroundColor:c.color}}),name]),node('div',{class:'row-actions'},[node('button',{text:'編集',onClick:()=>editCategory(c)}),node('button',{class:'delete',text:'削除',onClick:()=>deleteEntity('Category',c)})])]));
 });if(!state.catalog.categories.length)categoryList.append(empty('カテゴリがありません'));
 const filter=$('#productCategoryFilter'),selected=filter.value;filter.replaceChildren(node('option',{value:'',text:'全カテゴリ'}));state.catalog.categories.forEach(c=>filter.append(node('option',{value:c.id,text:c.name})));filter.value=state.catalog.categories.some(c=>c.id===selected)?selected:'';
 renderProducts();
}
async function toggleSoldOut(p,button){button.disabled=true;try{state.catalog=await api('setSoldOut',{id:p.id,revision:p.revision,soldOut:!p.soldOut});renderMenu();renderManagers();}catch(error){toast(message(error),true);}finally{button.disabled=false;}}
function renderProducts(){
 const query=$('#productSearch').value.trim().toLocaleLowerCase(),category=$('#productCategoryFilter').value;
 const visible=state.catalog.products.filter(p=>(!query||p.name.toLocaleLowerCase().includes(query))&&(!category||p.categoryId===category));
 const rows=visible.map(p=>[orderButtons('Product',p,visible),p.name+(p.soldOut?'（売切）':''),categoryFor(p.categoryId)?.name||'',yen(p.price),node('div',{class:'row-actions'},[node('button',{text:p.soldOut?'販売再開':'売切にする',onClick:event=>toggleSoldOut(p,event.currentTarget)}),node('button',{text:'編集',onClick:()=>editProduct(p)}),node('button',{class:'delete',text:'削除',onClick:()=>deleteEntity('Product',p)})])]);
 const area=$('#productManagerList');area.replaceChildren();if(rows.length)area.append(table(['','商品名','カテゴリ','価格',''],rows));else area.append(empty('商品がありません'));area.querySelectorAll('tbody tr').forEach((row,i)=>row.dataset.orderId=visible[i].id);
}
$('#productSearch').addEventListener('input',renderProducts);$('#productCategoryFilter').addEventListener('change',renderProducts);$('#addCategory').addEventListener('click',()=>editCategory());$('#addProduct').addEventListener('click',()=>editProduct());
function field(label,input){return node('label',{},[document.createTextNode(label),input]);}
function startEdit(kind,entity){editContext={kind,entity};$('#editError').textContent='';$('#editFields').replaceChildren();$('#editTitle').textContent=(kind==='Category'?'カテゴリ':'商品')+(entity?'を編集':'を追加');}
function editCategory(category){startEdit('Category',category);$('#editFields').append(field('カテゴリ名',node('input',{id:'editName',required:true,maxLength:80,value:category?.name||''})),field('カテゴリカラー',node('input',{id:'editColor',type:'color',value:category?.color||'#809b85'})),node('label',{class:'checkbox-label'},[node('input',{id:'editIsDrink',type:'checkbox',checked:category?.isDrink||false}),document.createTextNode('ドリンク扱いにする（客数に含める）')]),node('label',{class:'checkbox-label'},[node('input',{id:'editSetTarget',type:'checkbox',checked:category?.setTarget||false}),document.createTextNode('セット対象にする')]),node('p',{class:'muted small',text:'セット対象のうち、ドリンク扱いONを飲み物側、OFFをフード側として1品ずつ組み合わせ、フードを100円引きします。'}));dialog('editDialog');}
function editProduct(product){if(!state.catalog.categories.length){toast('先にカテゴリを追加してください。',true);return;}startEdit('Product',product);const select=node('select',{id:'editCategory',required:true});state.catalog.categories.forEach(c=>select.append(node('option',{value:c.id,text:c.name})));if(product)select.value=product.categoryId;$('#editFields').append(field('商品名',node('input',{id:'editName',required:true,maxLength:80,value:product?.name||''})),field('カテゴリ',select),field('価格（円）',node('input',{id:'editPrice',type:'number',required:true,step:1,min:-1000000,max:1000000,value:product?String(product.price):''})));dialog('editDialog');}
$('#editForm').addEventListener('submit',async event=>{event.preventDefault();const button=$('#editSave');button.disabled=true;$('#editError').textContent='';const {kind,entity}=editContext;const payload={name:$('#editName').value,...(entity?{id:entity.id,revision:entity.revision}:{})};if(kind==='Category'){payload.color=$('#editColor').value;payload.isDrink=$('#editIsDrink').checked;payload.setTarget=$('#editSetTarget').checked;}else{payload.categoryId=$('#editCategory').value;payload.price=Number($('#editPrice').value);}
 try{
  if(kind==='Category'&&!supportsSetDiscount())throw new Error(SET_BACKEND_WARNING);
  const result=await api('save'+kind,payload);
  if(kind==='Category'){
   const saved=result.categories.find(c=>c.name===payload.name);
   if(!saved||saved.setTarget!==payload.setTarget)throw new Error('セット対象の設定が保存されませんでした。GASのバージョンとセット対象列を確認してください。');
  }
  state.catalog=result;close('editDialog');renderMenu();renderManagers();toast('保存しました。');
 }catch(error){$('#editError').textContent=message(error);}finally{button.disabled=false;}});
async function deleteEntity(kind,entity){if(!await ask((kind==='Category'?'カテゴリ':'商品')+'を削除',`「${entity.name}」を削除します。過去の売上は削除されません。`))return;try{state.catalog=await api('delete'+kind,{id:entity.id,revision:entity.revision});renderMenu();renderManagers();toast('削除しました。');}catch(error){toast(message(error),true);}}
$('#rebuildAggregates').addEventListener('click',async()=>{const b=$('#rebuildAggregates');b.disabled=true;try{await api('refreshAggregates',{});toast('集計シートを更新しました。');}catch(error){toast(message(error),true);}finally{b.disabled=false;}});
async function loadHistory(reset){const generation=++historyGeneration;const offset=reset?0:state.history.length;$('#historyRefresh').disabled=true;$('#historyMore').disabled=true;
 try{const result=await api('history',{query:$('#historyQuery').value,from:$('#historyFrom').value,to:$('#historyTo').value,offset,limit:30});if(generation!==historyGeneration)return;state.history=reset?result.orders:state.history.concat(result.orders);state.historyTotal=result.total;state.historyMore=result.hasMore;renderHistory();}catch(error){toast(message(error),true);}finally{if(generation===historyGeneration){$('#historyRefresh').disabled=false;$('#historyMore').disabled=false;}}}
function renderHistory(){const list=$('#historyList');list.replaceChildren();$('#historyCount').textContent=state.historyTotal+'件の会計';state.history.forEach(order=>{const details=node('div',{class:'history-lines'});order.items.forEach(item=>details.append(node('div',{class:'history-line'},[node('span',{text:item.name+' ×'+item.quantity}),node('span',{text:yen(item.subtotal)})])));list.append(node('article',{class:'history-card'},[node('h2',{text:order.orderNumber}),node('span',{class:'history-time',text:order.datetime}),details,node('div',{class:'history-summary'},[node('span',{class:'muted small',text:order.quantity+'点 / 客数 '+order.guests}),node('strong',{text:yen(order.revenue)})]),order.cancellation?node('p',{class:'cancelled-sale',text:'取消済 '+order.cancellation.datetime+' / '+order.cancellation.reason}):node('button',{class:'danger cancel-sale-button',text:'会計取消',onClick:()=>openCancelSale(order)})]));});if(!state.history.length)list.append(empty('履歴がありません'));$('#historyMore').hidden=!state.historyMore;}
let cancelSaleAttempt=null,cancelSaleBusy=false;
function openCancelSale(order){
 cancelSaleAttempt={requestId:crypto.randomUUID(),orderNumber:order.orderNumber,amount:order.revenue};
 $('#cancelSaleAmount').textContent=order.orderNumber+' / '+yen(order.revenue);$('#cancelSaleReason').value='';$('#cancelSaleRefund').checked=order.revenue===0;$('#cancelSaleError').textContent='';dialog('cancelSaleDialog');
}
$('#cancelSaleForm').addEventListener('submit',async event=>{
 event.preventDefault();if(cancelSaleBusy||!cancelSaleAttempt)return;
 cancelSaleBusy=true;$('#cancelSaleSave').disabled=true;$('#cancelSaleDialog [data-close]').disabled=true;$('#cancelSaleError').textContent='';
 try{const result=await api('cancelSale',{...cancelSaleAttempt,reason:$('#cancelSaleReason').value,confirmRefund:$('#cancelSaleRefund').checked});close('cancelSaleDialog');toast(result.warning||(result.alreadyCanceled?'この会計は取消済みです。返金を重ねて行わないでください。':'取消を記録しました。'));await loadHistory(true);}
 catch(error){$('#cancelSaleError').textContent=message(error)+' 返金済みの場合、再度返金せずに記録を再送してください。';}
 finally{cancelSaleBusy=false;$('#cancelSaleSave').disabled=false;$('#cancelSaleDialog [data-close]').disabled=false;}
});
$('#cancelSaleDialog').addEventListener('cancel',event=>{if(cancelSaleBusy)event.preventDefault();});
$('#historyRefresh').addEventListener('click',()=>void loadHistory(true));$('#historyApply').addEventListener('click',()=>void loadHistory(true));$('#historyMore').addEventListener('click',()=>void loadHistory(false));$('#historyQuery').addEventListener('keydown',e=>{if(e.key==='Enter')void loadHistory(true);});
function setPeriod(period){$$('[data-period]').forEach(b=>b.classList.toggle('active',b.dataset.period===period));if(period==='today'){$('#dashboardFrom').value=today();$('#dashboardTo').value=today();}if(period==='all'){$('#dashboardFrom').value='';$('#dashboardTo').value='';}if(period!=='custom')void loadDashboard();}
$$('[data-period]').forEach(b=>b.addEventListener('click',()=>setPeriod(b.dataset.period)));$('#dashboardApply').addEventListener('click',()=>{setPeriod('custom');void loadDashboard();});$('#dashboardRefresh').addEventListener('click',()=>void loadDashboard());
async function loadDashboard(){const generation=++dashboardGeneration;const from=$('#dashboardFrom').value,to=$('#dashboardTo').value;if(from&&to&&from>to){toast('開始日は終了日以前にしてください。',true);return;}$('#dashboardRefresh').disabled=true;
 const errorArea=$('#dashboardError');errorArea.hidden=true;errorArea.textContent='';
 try{const data=await api('dashboard',{from,to});if(generation!==dashboardGeneration)return;
  if(!data||!data.overview||!Array.isArray(data.products)||!Array.isArray(data.categories)||!Array.isArray(data.hours)||!Array.isArray(data.days))throw new Error('ダッシュボードのデータ形式が古いようです。GASのCode.gs・Metrics.gsを更新して新バージョンをデプロイしてください。');
  state.metrics=data;state.reportPeriod={from,to,fetchedAt:new Date().toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false})};state.periodLabel=!from&&!to?'全期間':(from||'最初')+' 〜 '+(to||'最新');$('#dashboardRange').textContent=state.periodLabel+' / 更新 '+new Date().toLocaleTimeString('ja-JP');renderDashboard();
 }catch(error){if(generation!==dashboardGeneration)return;const explanation=message(error);state.metrics=null;renderReport();errorArea.textContent=explanation;errorArea.hidden=false;toast(explanation,true);}
 finally{if(generation===dashboardGeneration)$('#dashboardRefresh').disabled=false;}}
$$('[data-report]').forEach(button=>button.addEventListener('click',()=>{state.report=button.dataset.report;$$('[data-report]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-selected',String(b===button));});renderReport();}));
function overviewKpis(o){return node('div',{class:'kpi-grid'},POSReport.summary({overview:o}).map(x=>node('article',{class:'kpi'},[node('div',{class:'kpi-label',text:x.label}),node('div',{class:'kpi-value'},[document.createTextNode(x.value===null?'—':x.unit==='円'?yen(x.value):num(x.value)),node('span',{class:'kpi-unit',text:x.unit==='円'?'':x.unit})])])));}
function renderDashboard(){renderReport();}
function panel(title,children){return node('section',{class:'panel'},[node('div',{class:'panel-title'},[node('h2',{text:title})]),...children]);}
function salesTable(rows,product){return rows.length?table(product?['商品','カテゴリ','出数','売上','数量構成比','売上構成比']:['カテゴリ','出数','売上','数量構成比','売上構成比'],rows.map(x=>product?[x.name,x.categoryNames.join(' / '),num(x.quantity),yen(x.revenue),pct(x.quantityShare),pct(x.salesShare)]:[x.name,num(x.quantity),yen(x.revenue),pct(x.quantityShare),pct(x.salesShare)])):empty('販売データがありません');}
function renderReport(){const area=$('#dashboardReport');area.replaceChildren();const m=state.metrics;if(!m){area.append(empty('データを読み込んでいます'));return;}
 if(state.report==='overview')area.append(overviewKpis(m.overview));
 if(state.report==='products')area.append(node('div',{class:'report-stack'},[panel('カテゴリ別 出数・売上',[salesTable(m.categories,false)]),panel('商品別 出数・売上',[salesTable(m.products,true)])]));
 if(state.report==='report'){
  const summaryRows=POSReport.summary(m).map(x=>[x.label,x.value===null?'—':x.unit==='円'?yen(x.value):num(x.value)+' '+x.unit]);
  area.append(node('div',{class:'report-stack'},[
   panel('売上レポート',[node('div',{class:'report-toolbar'},[node('span',{class:'muted small',text:state.periodLabel}),node('button',{class:'secondary',text:'CSV出力',onClick:()=>exportReport(m,state.reportPeriod)})]),table(['項目','値'],summaryRows),node('p',{class:'muted small report-note',text:'売上は会計日、取消は取消日。売上は取消済み会計を除きます。'})])
  ]));
 }
 if(state.report==='hours')area.append(node('div',{class:'report-stack'},[panel('時間帯別売上',[m.hours.length?table(['時間帯','売上','構成比'],m.hours.map(x=>[x.name,yen(x.revenue),pct(x.salesShare)])):empty('販売データがありません')]),panel('日別売上',[m.days.length?table(['日付','売上','構成比'],m.days.map(x=>[x.name,yen(x.revenue),pct(x.salesShare)])):empty('販売データがありません')])]));
}
function exportReport(metrics,period){
 const csv=POSReport.csv(metrics,period),suffix=(period.from||'all')+'_'+(period.to||'latest');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=node('a',{href:url,download:'POS_report_'+suffix+'.csv'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const CASH_DENOMS=[10000,5000,2000,1000,500,100,50,10,5,1],cashDraftKey=KEY+'_cash_draft',cashAttemptKey=KEY+'_cash_attempt';
let cashStatus=null,cashBusy=false,cashLoadedDay='';
const cashTime=value=>new Date(value).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false});
CASH_DENOMS.forEach(value=>{
 const input=node('input',{id:'cashCount'+value,type:'number',inputMode:'numeric',min:0,max:100000,step:1,required:true,value:'0','aria-label':num(value)+'円の枚数'});
 $('#cashDenominations').append(node('div',{class:'cash-denomination'},[node('label',{htmlFor:input.id,text:yen(value)}),input,node('span',{class:'muted',text:'枚'}),node('output',{id:'cashSubtotal'+value,text:yen(0)})]));
});
function cashValues(){return {opening:Number($('#cashOpening').value),cashIn:Number($('#cashIn').value),cashOut:Number($('#cashOut').value),counts:CASH_DENOMS.map(v=>Number($('#cashCount'+v).value)),note:$('#cashNote').value.trim()};}
function renderCashTotals(){
 const v=cashValues(),actual=v.counts.reduce((s,n,i)=>s+n*CASH_DENOMS[i],0),theory=cashStatus?v.opening+cashStatus.sales+v.cashIn-v.cashOut:null;
 CASH_DENOMS.forEach((d,i)=>$('#cashSubtotal'+d).textContent=yen(v.counts[i]*d));
 const rows=[['当日現金増減',cashStatus?yen(cashStatus.sales):'—'],['実在高',yen(actual)],['理論在高',theory===null?'—':yen(theory)],['差異（実在高−理論在高）',theory===null?'—':yen(actual-theory)]];
 $('#cashTotals').replaceChildren(...rows.map(([label,value])=>node('div',{},[node('span',{text:label}),node('strong',{text:value})])));
 $('#cashPending').textContent=state.pending.length?'保存確認待ちの会計があります。保留を再送してから「更新」してください。':'';
 $('#cashSave').disabled=cashBusy||!cashStatus||Boolean(state.pending.length);
}
function fillCash(v){$('#cashOpening').value=String(v.opening||0);$('#cashIn').value=String(v.cashIn||0);$('#cashOut').value=String(v.cashOut||0);CASH_DENOMS.forEach((d,i)=>$('#cashCount'+d).value=String(v.counts?.[i]||0));$('#cashNote').value=v.note||'';}
function renderCashRecords(records){
 const area=$('#cashRecords');area.replaceChildren();if(!records.length){area.append(empty('点検履歴はありません'));return;}
 records.forEach(r=>{const details=node('details',{class:'cash-record'}),summary=node('summary',{text:cashTime(r.checkedAt)+'　実在高 '+yen(r.actual)+' ／ 理論 '+yen(r.theoretical)+' ／ 差異 '+yen(r.difference)});
 const rows=CASH_DENOMS.map((d,i)=>[yen(d),num(r.counts[i]),yen(r.counts[i]*d)]);
 details.append(summary,node('p',{class:'small',text:'営業日 '+r.day+' ／ 準備金 '+yen(r.opening)+' ／ 売上 '+yen(r.sales)+' ／ 入金累計 '+yen(r.cashIn)+' ／ 出金累計 '+yen(r.cashOut)}),table(['金種','枚数','金額'],rows));if(r.note)details.append(node('p',{class:'small',text:'メモ：'+r.note}));area.append(details);});
}
async function loadCash(){
 if(cashBusy)return;cashBusy=true;$('#cashRefresh').disabled=true;$('#cashFields').disabled=true;$('#cashError').textContent='';
 try{const data=await api('cashStatus',{});cashStatus=data;
  if(cashLoadedDay!==data.day){let draft=null;try{draft=JSON.parse(localStorage.getItem(cashDraftKey)||'null');}catch{}
   fillCash(draft?.day===data.day?draft.values:{opening:data.last?.opening||0,cashIn:data.last?.cashIn||0,cashOut:data.last?.cashOut||0});cashLoadedDay=data.day;
  }
  $('#cashAsOf').textContent='営業日 '+data.day+' ／ 売上取得 '+cashTime(data.asOf);renderCashRecords(data.records);
 }catch(error){cashStatus=null;$('#cashError').textContent=message(error);}
 finally{cashBusy=false;$('#cashFields').disabled=false;$('#cashRefresh').disabled=false;renderCashTotals();}
}
$('#cashForm').addEventListener('input',()=>{renderCashTotals();try{localStorage.setItem(cashDraftKey,JSON.stringify({day:cashStatus?.day||cashLoadedDay,values:cashValues()}));}catch{}});
$('#cashRefresh').addEventListener('click',()=>void loadCash());
$('#cashForm').addEventListener('submit',async event=>{
 event.preventDefault();if(cashBusy||!cashStatus||state.pending.length)return;
 const values=cashValues(),day=cashStatus.day,fingerprint=JSON.stringify({day,...values});let attempt;
 try{attempt=JSON.parse(localStorage.getItem(cashAttemptKey)||'null');if(attempt?.fingerprint!==fingerprint){attempt={fingerprint,id:window.crypto?.randomUUID?crypto.randomUUID():'cash-'+Date.now()+'-'+Math.random().toString(36).slice(2)};localStorage.setItem(cashAttemptKey,JSON.stringify(attempt));}}
 catch{$('#cashError').textContent='端末に送信情報を保存できません。空き容量・ブラウザ設定を確認してください。';return;}
 cashBusy=true;$('#cashFields').disabled=true;$('#cashRefresh').disabled=true;$('#cashError').textContent='';
 try{const record=await api('saveCashInspection',{...values,day,salesToken:cashStatus.salesToken,requestId:attempt.id});
  try{localStorage.removeItem(cashAttemptKey);localStorage.removeItem(cashDraftKey);}catch{}
  toast('点検を記録しました：'+cashTime(record.checkedAt)+' ／ 差異 '+yen(record.difference));
 }catch(error){$('#cashError').textContent=message(error)+' 通信失敗時は入力内容を変えずに再度記録すると、同じ点検IDで確認します。';}
 finally{cashBusy=false;$('#cashFields').disabled=false;$('#cashRefresh').disabled=false;renderCashTotals();}
 if(!$('#cashError').textContent)await loadCash();
});

window.addEventListener('offline',()=>{$('#connectionState').textContent='オフライン';toast('オフラインです。会計は端末に保留されます。',true);});
setInterval(()=>{if(document.visibilityState==='visible'&&state.page==='history')void loadHistory(true);},15000);
$('#dashboardFrom').value=today();$('#dashboardTo').value=today();renderCart();renderPending();renderMenu();
$('#app').hidden=false;
(async()=>{
 if(!storageReady){toast('端末の保存データを読めません。サイトデータを削除せずに確認してください。',true);return;}
 if(!native&&!endpoint){openConnection();return;}
 try{await refreshCatalog();void retryPending();}catch(error){if(!native)openConnection(message(error));}
})();
})();
