const fs=require('fs'),vm=require('vm'),crypto=require('crypto'),path=require('path');
function createRuntime(){
 const sheets=new Map(),properties=new Map(),cache=new Map(),logs=[];let fault=null;
 class Sheet{
  constructor(name){this.name=name;this.rows=[];this.maxRows=1000;this.maxCols=26;}
  getLastRow(){let i=this.rows.length;while(i&&!this.rows[i-1].some(v=>v!==''&&v!==undefined))i--;return i;}
  getLastColumn(){return Math.max(0,...this.rows.slice(0,this.getLastRow()).map(r=>r.length));}
  getMaxRows(){return this.maxRows;}getMaxColumns(){return this.maxCols;}
  insertRowsAfter(n,count){this.maxRows=n+count;}insertColumnsAfter(n,count){this.maxCols=n+count;}
  setFrozenRows(){}hideSheet(){this.hidden=true;}
  getRange(r,c,n=1,m=1){const s=this;if(r+n-1>s.maxRows||c+m-1>s.maxCols)throw Error('range exceeds grid');return{
   getValues(){return Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>s.rows[r-1+i]?.[c-1+j]??''));},
   setValues(values){if(fault&&fault(s.name,r,c,values)){fault=null;throw Error('simulated write failure');}if(values.length!==n||values.some(row=>row.length!==m))throw Error('invalid rectangular range');values.forEach((row,i)=>{s.rows[r-1+i]??=[];row.forEach((v,j)=>s.rows[r-1+i][c-1+j]=v);});return this;},
   setValue(value){return this.setValues([[value]]);},
   clearContent(){for(let i=r-1;i<r-1+n;i++)for(let j=c-1;j<c-1+m;j++){s.rows[i]??=[];s.rows[i][j]='';}return this;},setNumberFormat(){return this;}};}
 }
 const ss={getSheetByName:n=>sheets.get(n),insertSheet:n=>{const s=new Sheet(n);sheets.set(n,s);return s;},setSpreadsheetTimeZone(){}};
 function asBuffer(value){return typeof value==='string'?Buffer.from(value):Buffer.from(value.map(v=>(v+256)%256));}
 const ctx={Date,Map,Set,console:{log:m=>logs.push(m),error(){}},SpreadsheetApp:{openById:()=>ss,flush(){}},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,String(v))})},CacheService:{getScriptCache:()=>({get:k=>{const v=cache.get(k);return v&&v.expiry>Date.now()?v.value:null;},put:(k,v,ttl)=>cache.set(k,{value:v,expiry:Date.now()+ttl*1000}),remove:k=>cache.delete(k)})},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},getUuid:()=>crypto.randomUUID(),computeDigest:(_,text)=>Array.from(crypto.createHash('sha256').update(text).digest()),base64EncodeWebSafe:(v)=>asBuffer(v).toString('base64url'),base64DecodeWebSafe:v=>Array.from(Buffer.from(v,'base64url')),computeHmacSha256Signature:(text,secret)=>Array.from(crypto.createHmac('sha256',secret).update(text).digest()),newBlob:v=>({getDataAsString:()=>asBuffer(v).toString('utf8')}),formatDate:(date,tz,format)=>{
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return format.replace(/yyyy|MM|dd|HH|mm|ss/g,k=>({yyyy:p.year,MM:p.month,dd:p.day,HH:p.hour,mm:p.minute,ss:p.second})[k]);}},ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({text,setMimeType(){return this;}})},HtmlService:{createHtmlOutputFromFile:()=>({setTitle(){return this;},addMetaTag(){return this;}})}};
 vm.createContext(ctx);const root=path.join(__dirname,'..');vm.runInContext(fs.readFileSync(path.join(root,'Metrics.gs'),'utf8'),ctx);vm.runInContext(fs.readFileSync(path.join(root,'Code.gs'),'utf8'),ctx);ctx.setupV2_();
 function call(action,payload={}){return JSON.parse(JSON.stringify(ctx.apiV2(action,JSON.parse(JSON.stringify(payload)))));}
 function ok(action,payload={}){const result=call(action,payload);if(!result.success)throw Error(result.error);return result.data;}
 function seed(){
  ok('saveCategory',{name:'コーヒー',color:'#795548',isDrink:true});ok('saveCategory',{name:'ラテ',color:'#d8bea3',isDrink:true});ok('saveCategory',{name:'ソフトドリンク',color:'#b8dff0',isDrink:true});ok('saveCategory',{name:'フード',color:'#f4c79d',isDrink:false});ok('saveCategory',{name:'その他',color:'#d5d8dc',isDrink:false});
  const cat=ok('bootstrap');const category=name=>cat.categories.find(x=>x.name===name).id;
  [['ブレンド',400,'コーヒー'],['エチオピア',400,'コーヒー'],['インドネシア',400,'コーヒー'],['コロンビア',500,'コーヒー'],['デカフェ',400,'コーヒー'],['カフェラテ',500,'ラテ'],['キャラメルラテ',600,'ラテ'],['レモンスカッシュ',200,'ソフトドリンク'],['アップル',200,'ソフトドリンク'],['クッキー',150,'フード'],['マフィン',200,'フード'],['チョコレート',150,'フード'],['ステッカー',100,'その他']].forEach(([name,price,cat])=>ok('saveProduct',{name,price,categoryId:category(cat)}));
 }
 return {ctx,ss,sheets,properties,logs,call,ok,seed,setFault:fn=>fault=fn};
}
module.exports={createRuntime};
