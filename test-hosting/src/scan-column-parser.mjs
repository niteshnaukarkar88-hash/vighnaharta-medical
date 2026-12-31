const scanHeaderPattern=/\b(?:PRODUCT\s*(?:NAME|DESCRIPTION)|ITEM\s*(?:NAME|DESCRIPTION)|DESCRIPTION\s+OF\s+GOODS|MEDICINE\s+NAME|PARTICULARS|DESCRIPTION|PRODUCT|ITEM|MEDICINE|HSN\s*\/\s*SAC|HSN(?:\s*CODE)?|BATCH(?:\s*(?:NO\.?|NUMBER))?|EXPIRY(?:\s*DATE)?|EXP\.?\s*DT|EXP\.?|FREE\s*(?:QTY|QUANTITY)?|F\.?QTY|QTY|QUANTITY|PURCHASE\s*RATE|P\.?RATE|PTR|RATE|MRP|DISCOUNT|DISC\.?|CGST|SGST|IGST|AMOUNT|TOTAL|PACK(?:ING)?|GST)\b/gi;
function scanHeaderKey(label){
 const text=label.toUpperCase().replace(/[^A-Z]/g,'');
 if(/^(PRODUCT|ITEM|DESCRIPTION|MEDICINE|PARTICULARS)/.test(text))return 'name';
 if(text.startsWith('HSN'))return 'hsn';
 if(text.startsWith('BATCH'))return 'batch';
 if(text.startsWith('EXP'))return 'expiry';
 if(text.startsWith('FREE')||text==='FQTY')return 'free';
 if(['QTY','QUANTITY'].includes(text))return 'qty';
 if(text==='PTR'||text.endsWith('RATE'))return 'rate';
 if(text.startsWith('DISC'))return 'discount';
 return text.toLowerCase();
}
function scanReadAmount(text){
 const value=(text||'').trim().replace(/^(?:₹|RS\.?|INR)\s*/i,'').replace(/\s*(?:PCS|NOS|BOX|STRIPS?|PACKS?)$/i,'').trim();
 return /^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value)?value.replace(/,/g,''):'';
}
function scanReadExpiry(text,scanDateParts){
 const value=(text||'').trim();
 let m=value.match(/^(0?[1-9]|1[0-2])\s*[/.\-]\s*(20\d{2}|\d{2})$/);
 if(m)return (m[2].length===2?'20'+m[2]:m[2])+'-'+m[1].padStart(2,'0');
 if(/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(value))return value;
 return scanDateParts(value).slice(0,7);
}
export function scanColumnRows(raw,purchase,scanDateParts){
 const lines=raw.split('\n');
 const headers=lines.map(line=>[...line.matchAll(scanHeaderPattern)].map(m=>({key:scanHeaderKey(m[0]),index:m.index})));
 const table=lines.findIndex((line,index)=>{
  const names=headers[index].map(c=>c.key);
  return names.includes('name')&&names.includes('qty')&&(names.includes('batch')||names.includes('hsn'))&&/\s{2,}|\|/.test(line);
 });
 if(table<0)return [];
 const columns=headers[table];
 const rows=[];
 for(const line of lines.slice(table+1)){
  if(/^\s*(?:net\b|grand total|total\b|sub\s*total|taxable\b|please pay)/i.test(line))break;
  const pipeRow=line.includes('|');
  let pipeOffset=0;
  const cells=(pipeRow
   ?line.split('|').map(text=>{const cell={text:text.trim(),index:pipeOffset};pipeOffset+=text.length+1;return cell;})
   :[...line.matchAll(/\S(?:.*?\S)?(?=[ \t]{2,}|$)/g)].map(m=>({text:m[0].trim(),index:m.index})).filter(cell=>cell.text));
  const values={};
  if(cells.length===columns.length||(cells.length===columns.length+1&&/^\d+[.)]?$/.test(cells[0].text))){
   cells.slice(-columns.length).forEach((cell,index)=>{values[columns[index].key]=cell.text});
  }else{
   for(const cell of cells){
    const column=columns.reduce((best,next)=>Math.abs(next.index-cell.index)<Math.abs(best.index-cell.index)?next:best);
    if(values[column.key]){values[column.key]='';continue}
    values[column.key]=cell.text;
   }
  }
  const qty=scanReadAmount(values.qty);
  const hsn=/^\d{4,8}$/.test(values.hsn||'')?values.hsn:'';
  const expiry=scanReadExpiry(values.expiry,scanDateParts);
  const batch=/^[\w-]+(?: [\w-]+)?$/.test(values.batch||'')?values.batch:'';
  if((qty&&+qty<=0)||(!qty&&!(batch&&expiry))||!/^[A-Z0-9][^|]*[A-Z]/i.test(values.name||'')||!(hsn||expiry))continue;
  const amountOrPercent=value=>{
   const match=(value||'').match(/^\s*([\d.]+)\s*(%)?\s*$/);
   return match&&scanReadAmount(match[1])?match[1]+(match[2]||''):'';
  };
  rows.push([values.name,batch,expiry,qty,'',scanReadAmount(values.free),
   purchase?scanReadAmount(values.rate):'',scanReadAmount(values.mrp),purchase?'':scanReadAmount(values.rate),
   hsn,...['discount','cgst','sgst','igst'].map(key=>amountOrPercent(values[key]))].join(' | '));
 }
 return rows;
}
