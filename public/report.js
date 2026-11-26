/* The report uses one fetched dashboard snapshot for both screen and CSV. */
var POSReport=(function(){
 function summary(m){const o=m.overview;return [
  {label:'売上',value:o.revenue,unit:'円'},
  {label:'客数',value:o.guests,unit:'人相当'},
  {label:'取引数',value:o.orders,unit:'件'},
  {label:'客単価',value:o.guests?o.guestAverage:null,unit:'円'},
  {label:'取引単価',value:o.orders?o.orderAverage:null,unit:'円'},
  {label:'販売総数',value:o.quantity,unit:'点'},
  {label:'会計後取消',value:o.cancelledCount||0,unit:'件'},
  {label:'取消総額',value:o.cancelledTotal||0,unit:'円'}
 ];}
 function rows(m,period){return [
  ['知恵の庭 POS 売上レポート'],
  ['開始日',period.from||'指定なし'],['終了日',period.to||'指定なし'],['取得日時',period.fetchedAt||''],
  ['集計基準','売上は会計日、取消は取消日。売上・客数・取引数・販売総数は取消済み会計を除く。'],[],
  ['概要','値','単位'],...summary(m).map(x=>[x.label,x.value,x.unit])
 ];}
 function csv(m,period){
  function cell(value){
   if(value===null||value===undefined)return '""';
   let text=String(value);
   // Keep exported text safe when opened in spreadsheet software.
   if(typeof value==='string'&&/^[\s]*[=+@-]|^[\t\r\n]/.test(text))text="'"+text;
   return '"'+text.replace(/"/g,'""')+'"';
  }
  return '\ufeff'+rows(m,period).map(row=>row.map(cell).join(',')).join('\r\n');
 }
 return {summary:summary,rows:rows,csv:csv};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=POSReport;
