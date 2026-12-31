const materialCategories=new Set(['تغليف','تعبئة وتغليف','مواد التغليف','مواد التعبئة والتغليف','دعاية','مواد الدعاية','مواد التعبئة والتغليف والدعاية']);
export const isMaterial=value=>materialCategories.has(String(value??'').trim());
const clean=v=>String(v??'').trim().replace(/\s+/g,' ');
const digits=v=>clean(v).replace(/[٠-٩]/g,z=>'٠١٢٣٤٥٦٧٨٩'.indexOf(z)).replace(/[۰-۹]/g,z=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(z)).replace(/٫/g,'.');
function value(v,allowBlank=false){
 const s=digits(v);if(!s&&allowBlank)return 0;
 if(!/^\d+(?:\.\d+)?$/.test(s)||!Number.isFinite(Number(s)))throw Error('القيمة الرقمية غير صحيحة: '+s);
 return Number(s)
}
const exact=(x,places)=>Math.abs(x*10**places-Math.round(x*10**places))<0.000001;
const round=(x,p)=>Math.round((x+Number.EPSILON)*10**p)/10**p;
export function parseProductRows(matrix,existingProducts=[],existingUnits=[]){
 const h=(matrix[0]||[]).map(clean);
 const ix=(...names)=>h.findIndex(x=>names.includes(x));
 const columns={code:ix('كود الصنف'),barcode:ix('الباركود'),name:ix('اسم الصنف'),category:ix('التصنيف'),unit:ix('الوحدة','الوحدة الأساسية'),content:ix('الوحدة = كم','الوحدة=كم'),cost:ix('التكلفة','تكلفة الوحدة'),price:ix('سعر البيع'),reorder:ix('حد إعادة الطلب')};
 if(Object.entries(columns).some(([k,v])=>k!=='content'&&v<0))throw Error('عناوين الملف غير مطابقة. استخدم نفس نموذج الأصناف (الوحدة، الوحدة = كم، التكلفة، سعر البيع).');
 const codes=new Set(existingProducts.map(p=>clean(p.code))),bars=new Set([...existingProducts,...existingUnits].map(p=>clean(p.barcode)).filter(Boolean));
 const products=[],errors=[],preview=[];
 for(let i=1;i<matrix.length;i++){
  const row=matrix[i];if(!row.some(v=>clean(v)))continue;
  const get=k=>columns[k]<0?'':clean(row[columns[k]]);
  try{
   let code=get('code'),name=get('name'),category=get('category'),unit=get('unit'),barcode=get('barcode')||null,content=digits(get('content'));
   if(!name||!unit)throw Error('الاسم والوحدة مطلوبان');
   if(!code){do{code=(isMaterial(category)?'MAT-':'CF-')+globalThis.crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase()}while(codes.has(code))}
   if(codes.has(code))throw Error('الكود مكرر');
   if(barcode&&bars.has(barcode))throw Error('الباركود مكرر');
   let cost=value(get('cost')),price=value(get('price')),reorder=value(get('reorder'),true),weight=null,pack_unit=null,pack_factor=null,pack_barcode=null,note='';
   if(!exact(cost,2)||!exact(price,2)||!exact(reorder,3))throw Error('الأسعار حتى منزلتين وحد الطلب حتى 3 منازل');
   if(isMaterial(category)){
    if(price!==0)throw Error('سعر البيع لمواد التغليف والدعاية يجب أن يكون صفرًا');
    if(content){
     const m=content.match(/^(\d+)\s*(?:حبة|حبه|حبات|قطعة|قطعه|قطع|استكر|ملصق|كيس|علبة|علبه)$/);
     if(!m||Number(m[1])<=0)throw Error('اكتب عدد الحبات في العبوة، مثال 500 حبة');
     const count=Number(m[1]);
     if(['حبة','حبه','قطعة','قطعه'].includes(unit)){
      if(count!==1)throw Error('إذا كانت الوحدة حبة يجب أن تكون = 1 حبة');
      unit='حبة';
     }else{
      if(count>1000000)throw Error('عدد الحبات كبير جدًا');
      pack_unit=unit;pack_factor=count;pack_barcode=barcode;barcode=null;unit='حبة';
      const original=cost;cost=round(cost/count,2);reorder=round(reorder*count,3);
      note=pack_unit+' = '+count+' حبة؛ تكلفة الحبة '+cost.toFixed(2)+' ر.س';
      if(Math.abs(cost*count-original)>.005)note+=' (تكلفة الحبة تقريبية؛ راجع تكلفة العبوة '+original+' ر.س مع المحاسب)';
     }
    }else if(!['حبة','حبه','قطعة','قطعه'].includes(unit))throw Error('سجل عدد الحبات داخل الكرتون/الرزمة حتى يمكن عدها منفردة');
    else unit='حبة';
   }else if(content){
    const m=content.match(/^(\d+(?:\.\d+)?)\s*(كيلو(?:جرام)?|كيلوجرام|كليو|كجم|كغ|kg|جرام|غرام|جم|غ|g)$/i);
    if(!m)throw Error('حدد الوزن الصافي للوحدة بالكيلو أو الجرام، أو اتركه فارغًا إذا لم ينطبق');
    weight=Number(m[1])*(/^(جرام|غرام|جم|غ|g)$/i.test(m[2])?.001:1);
    if(weight<=0||!exact(weight,6))throw Error('الوزن غير صحيح');
    note='وزن الوحدة: '+weight+' كجم';
   }
   const p={code,barcode,name,category:category||null,base_unit:unit,cost,selling_price:price,reorder_level:reorder,kg_per_base:weight,pack_unit,pack_factor,pack_barcode};
   codes.add(code);if(barcode)bars.add(barcode);if(pack_barcode)bars.add(pack_barcode);products.push(p);preview.push({row:i+1,...p,note});
  }catch(e){errors.push({row:i+1,name:get('name')||'بدون اسم',errors:e.message})}
 }
 return {products,errors,preview}
}
