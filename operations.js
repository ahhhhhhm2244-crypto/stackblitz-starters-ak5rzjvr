import {isMaterial} from './product-import.js?v=20261230-4';
const el=(tag,text='',attrs={})=>{const x=document.createElement(tag);if(text)x.textContent=text;Object.assign(x,attrs);return x;};
const panel=(title,...children)=>{const x=el('section','',{className:'panel ops-panel'});x.append(el('h2',title),...children);return x;};
const label=(title,control)=>{const x=el('label','',{className:'ops-field'});x.append(el('span',title),control);return x;};
const input=(type='text',value='',extra={})=>el('input','',{type,value,...extra});
const num=(value='',step='0.001',min='0')=>input('number',value,{step,min});
const select=(items=[],placeholder='اختر')=>{const x=el('select');if(placeholder)x.append(el('option',placeholder,{value:''}));items.forEach(([v,t])=>x.append(el('option',t,{value:String(v)})));return x;};
const grid=(...children)=>{const x=el('div','',{className:'ops-grid'});x.append(...children);return x;};
const button=(text,fn,msg)=>{const b=el('button',text,{type:'button'});b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{if(msg)msg.textContent='جاري التنفيذ...';await fn();}catch(e){if(msg)msg.textContent='تعذر التنفيذ: '+(e.message||e);else alert(e.message||e);}finally{b.disabled=false;}});return b;};
const table=(headers,rows)=>{const wrap=el('div','',{className:'ops-table'}),t=el('table','',{className:'products-table'}),head=el('thead'),tr=el('tr');headers.forEach(h=>tr.append(el('th',h)));head.append(tr);const body=el('tbody');for(const rr of rows){const r=el('tr');rr.forEach(v=>{const td=el('td');td.append(v instanceof Node?v:document.createTextNode(String(v??'—')));r.append(td);});body.append(r);}t.append(head,body);wrap.append(t);if(!rows.length)wrap.append(el('p','لا توجد سجلات.'));return wrap;};
const qty=x=>Number(x||0).toLocaleString('en',{maximumFractionDigits:3});
const money=x=>Number(x||0).toFixed(2)+' ر.س';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const n=(x,min=0)=>{if(x.value===''||!Number.isFinite(Number(x.value))||Number(x.value)<min)throw Error('أدخل رقمًا صحيحًا');return Number(x.value);};
const req=(x,msg)=>{if(!x.value.trim())throw Error(msg);return x.value.trim();};
const productLabel=p=>p? p.name+' | '+p.code+' ('+p.base_unit+')':'صنف غير موجود';
const heading=(root,title,desc)=>{root.replaceChildren(el('h1',title),el('p',desc,{className:'ops-note'}));};
export function installOperations(db,fetchAll,onProductsChanged) {
 let products=[], units=[], branches=[], suppliers=[];
 const rpc=async(name,args={})=>{const r=name==='get_manufacturing_wip'?await fetchAll(()=>db.rpc(name,args).order('order_id').order('input_id')):await db.rpc(name,args);if(r.error)throw r.error;return r.data;};
 const read=async(tableName,columns='*',filters=q=>q)=>{const r=await fetchAll(()=>(tableName==='manufacturing_consumptions'?filters(db.from(tableName).select(columns)).order('receipt_id').order('input_id'):filters(db.from(tableName).select(columns)).order('id')));if(r.error)throw r.error;return r.data;};
 const load=async()=>{[products,units,branches]=await Promise.all([read('products'),read('product_units'),read('branches')]);};
 const product=id=>products.find(p=>String(p.id)===String(id));
 const branch=id=>branches.find(b=>String(b.id)===String(id))?.name||id;
 const supp=id=>suppliers.find(b=>String(b.id)===String(id))?.name||id;
 const pSelect=(foodOnly=false)=>select(products.filter(p=>p.active&&(!foodOnly||!isMaterial(p.category))).map(p=>[p.id,productLabel(p)]));
 const bSelect=()=>select(branches.filter(b=>b.active).map(b=>[b.id,b.name]));
 const unitOptions=(p)=>p?[{unit:p.base_unit,factor:1,selling_price:p.selling_price},...units.filter(u=>String(u.product_id)===String(p.id))]:[];
 const fac=(p,u)=>Number(unitOptions(p).find(z=>z.unit===u)?.factor||0);
 const status={draft:'مسودة',posted:'معتمدة',cancelled:'ملغاة',open:'تحت التصنيع',closed:'مكتملة'};
 const kind={sorting:'فرز وتصنيف',packing:'إعادة تعبئة',manufacturing:'تصنيع',mixing:'خلط'};
 function itemEditor(container,purchase=false) {
   const rows=[];
   function add(initial={}) {
     const box=el('div','',{className:'ops-line'}), p=pSelect(!purchase), u=select([]), q=num(initial.entered_quantity??initial.quantity??''), c=num(initial.unit_cost??'','0.01'), sp=num(initial.selling_price_at_purchase??'','0.01'), change=input('checkbox','',{checked:!!initial.update_default_selling_price}), calc=el('small');
     const fill=()=>{const pp=product(p.value);u.replaceChildren(...unitOptions(pp).map(z=>el('option',z.unit+' × '+z.factor,{value:z.unit})));if(purchase&&pp){c.value=pp.cost??0;sp.value=pp.selling_price??0;}preview();};
     const preview=()=>{const pp=product(p.value),base=Number(q.value||0)*fac(pp,u.value),kg=base*Number(pp?.kg_per_base||0);calc.textContent=pp?qty(base)+' '+pp.base_unit+(pp.kg_per_base?' | '+qty(kg)+' كجم':' | الوزن غير محدد')+(purchase?' | '+money(base*Number(c.value||0)):''):'';};
     p.addEventListener('change',fill);[q,u,c].forEach(x=>x.addEventListener('input',preview));
     p.dataset.outputProduct='1'; const row={p,u,q,c,sp,change,box};rows.push(row);
     const del=button('حذف',()=>{rows.splice(rows.indexOf(row),1);box.remove();});
     box.append(grid(label('الصنف',p),label('الوحدة',u),label('الكمية',q),...(purchase?[label('تكلفة الوحدة الأساسية (ريال)',c),label('بيع الوحدة الأساسية (ريال)',sp),label('تحديث سعر البيع',change)]:[])),calc,del);container.append(box);
     if(initial.product_id){p.value=String(initial.product_id);fill();u.value=initial.entered_unit||product(p.value)?.base_unit||'';if(purchase){c.value=initial.unit_cost;sp.value=initial.selling_price_at_purchase;}preview();}
   }
   function data(){return rows.map(r=>{const pp=product(req(r.p,'اختر الصنف'));const unit=req(r.u,'اختر الوحدة');const quantity=n(r.q,0.001);return {product_id:Number(pp.id),unit,quantity,...(purchase?{unit_cost:n(r.c),selling_price:n(r.sp),update_price:r.change.checked}:{})};});}
   function clear(){rows.splice(0);container.replaceChildren();}
   return {rows,add,data,clear};
 }
 async function unitsPage(){
   await load();const root=document.getElementById('unitsPage');heading(root,'وحدات وأوزان الأصناف','وحدة المخزون الأساسية لا تتغير. أضف وحدة بيع أو تعبئة بمعامل ثابت، وحدد وزن الوحدة الأساسية عند الحاجة للتصنيع.');
   const p=pSelect(),w=num('','0.000001'),u=input(),f=num('','0.000001'),barcode=input(),price=num('','0.01'),msg=el('p','',{className:'ops-message'}),details=el('div');
   function show(){const pp=product(p.value);w.value=pp?.kg_per_base??'';details.replaceChildren(table(['الوحدة','المعامل للوحدة الأساسية','الباركود','سعر البيع'],unitOptions(pp).map(z=>[z.unit,z.factor,z.barcode||'—',z.selling_price==null?'—':money(z.selling_price)])));}
   p.addEventListener('change',show);
   const reload=async()=>{const v=p.value;await load();p.replaceChildren(...pSelect().children);p.value=v;show();};
   root.append(panel('تعريف الوزن والوحدات',label('الصنف',p),grid(label('وزن الوحدة الأساسية بالكيلو (صافي التمر)',w),button('حفظ الوزن',async()=>{await rpc('set_product_weight',{p_product_id:Number(req(p,'اختر الصنف')),p_kg_per_base:n(w,0.000001)});await reload();await onProductsChanged();msg.textContent='تم حفظ الوزن';},msg)),grid(label('اسم الوحدة الإضافية',u),label('كم وحدة أساسية داخلها؟',f),label('باركود (اختياري)',barcode),label('سعر البيع للوحدة الإضافية',price)),button('حفظ الوحدة',async()=>{await rpc('save_product_unit',{p_product_id:Number(req(p,'اختر الصنف')),p_unit:req(u,'أدخل اسم الوحدة'),p_factor:n(f,0.000001),p_barcode:barcode.value||null,p_selling_price:price.value===''?null:n(price)});await reload();await onProductsChanged();msg.textContent='تم حفظ الوحدة';},msg),msg,details));show();
 }
 async function manufacturingPage(){
   await load();const root=document.getElementById('manufacturingPage');heading(root,'التصنيع والفرز','اصرف الخام إلى تحت التصنيع، ثم سجل دفعات الاستلام والمرتجع والهالك. لا يدخل الإنتاج في المخزون إلا عند حفظ الدفعة المطابقة للوزن.');
   const msg=el('p','',{className:'ops-message'}),source=bSelect(),dest=bSelect(),typ=select(Object.entries(kind),''),processor=input(),notes=input(),rawBox=el('div'),raw=itemEditor(rawBox),history=el('div'),receive=el('section','',{className:'panel',hidden:true});
   // New output SKU can be added directly here, keeping base stock zero.
   const newCode=input(),newName=input(),newUnit=input('text','كيلو'),newWeight=num('1','0.000001'),newBarcode=input(),newCost=num('0','0.01'),newPrice=num('0','0.01');
   const create=button('إنشاء الصنف الناتج',async()=>{
     const data={code:req(newCode,'الكود مطلوب'),name:req(newName,'اسم الصنف مطلوب'),base_unit:req(newUnit,'الوحدة الأساسية مطلوبة'),kg_per_base:n(newWeight,0.000001),barcode:newBarcode.value.trim()||null,cost:n(newCost),selling_price:n(newPrice),reorder_level:0,active:true};
     const r=await db.from('products').insert(data);if(r.error)throw r.error;await load();await onProductsChanged();msg.textContent='تم إنشاء الصنف برصيد صفر. أضفه في دفعة الاستلام.'; if(!receive.hidden&&activeOrder){receive.querySelectorAll('select[data-output-product]').forEach(sel=>{const v=sel.value;sel.replaceChildren(...pSelect(true).children);sel.value=v;});}
   },msg);
   let activeOrder=null;
   async function list(){
     const [orders,inputs,wip,receipts,outputs,consumptions]=await Promise.all([read('manufacturing_orders'),read('manufacturing_inputs'),rpc('get_manufacturing_wip'),read('manufacturing_receipts'),read('manufacturing_outputs'),read('manufacturing_consumptions')]);
     const totalKg=wip.reduce((a,r)=>a+Number(r.quantity_kg),0);
     history.replaceChildren(el('h3','الوزن المتبقي تحت التصنيع: '+qty(totalKg)+' كجم'),table(['الأمر','الصنف الخام','الكمية المتبقية','كجم','جرد فعلي'],wip.map(r=>[orders.find(o=>o.id===r.order_id)?.reference,productLabel(product(r.product_id)),qty(r.quantity),qty(r.quantity_kg),button('تسجيل جرد',async()=>{const v=prompt('الكمية الفعلية بالوحدة الأساسية: '+product(r.product_id)?.base_unit);if(v===null||v.trim()==='')return;if(!Number.isFinite(Number(v))||Number(v)<0)throw Error('كمية غير صحيحة');await rpc('count_manufacturing_wip',{p_input_id:r.input_id,p_counted_quantity:Number(v),p_notes:null});await list();msg.textContent='تم تسجيل الجرد تحت التصنيع دون تعديل الرصيد';},msg)])));
     const counts=await read('manufacturing_wip_counts');history.append(table(['جرد تحت التصنيع','الصنف','المتوقع','الفعلي','الفرق','التاريخ'],counts.slice().reverse().map(c=>[c.id,productLabel(product(inputs.find(i=>i.id===c.input_id)?.product_id)),qty(c.expected_quantity),qty(c.counted_quantity),qty(Number(c.counted_quantity)-Number(c.expected_quantity)),c.created_at])));
     history.append(table(['الأمر','من / إلى','النوع','الحالة','إجراءات'],orders.slice().reverse().map(o=>{
       const actions=el('div','',{className:'ops-actions'});if(o.status==='open'){actions.append(button('استلام دفعة',()=>openReceipt(o),msg));if(!receipts.some(r=>r.order_id===o.id))actions.append(button('إلغاء الصرف',async()=>{const reason=prompt('سبب الإلغاء');if(!reason)return;await rpc('cancel_manufacturing',{p_order_id:o.id,p_reason:reason});receive.hidden=true;await list();msg.textContent='تم إلغاء الصرف';},msg));}
       actions.append(button('التفاصيل',()=>{const rids=receipts.filter(r=>r.order_id===o.id);const d=el('section','',{className:'panel'});d.append(el('h3',o.reference),table(['الخامات المصروفة','الكمية الأساسية','الوزن'],inputs.filter(i=>i.order_id===o.id).map(i=>[productLabel(product(i.product_id)),qty(i.quantity),qty(Number(i.quantity)*Number(i.kg_per_base))+' كجم'])));for(const r of rids){d.append(el('h4','دفعة '+r.id+' | هالك '+qty(r.loss_kg)+' كجم | مصاريف '+money(r.expenses)),table(['الخامة','مستهلك (أساسي)','مرتجع خام (أساسي)'],consumptions.filter(c=>c.receipt_id===r.id).map(c=>[productLabel(product(inputs.find(i=>i.id===c.input_id)?.product_id)),c.consumed,c.returned])),table(['الناتج','الكمية','الوزن','تكلفة موزعة'],outputs.filter(i=>i.receipt_id===r.id).map(i=>[productLabel(product(i.product_id)),i.quantity,qty(Number(i.quantity)*Number(i.kg_per_base)),money(i.allocated_cost)])));}history.append(d);d.scrollIntoView();msg.textContent='تم تحميل تفاصيل الأمر';},msg));
       return [o.reference,branch(o.source_branch_id)+' ← '+branch(o.destination_branch_id),kind[o.kind],status[o.status],actions];
     })));
   }
   async function openReceipt(o){
     activeOrder=o;const wip=(await rpc('get_manufacturing_wip')).filter(r=>r.order_id===o.id);receive.hidden=false;receive.replaceChildren(el('h2','استلام دفعة: '+o.reference));const lines=[];
     wip.forEach(r=>{const c=num('0'),ret=num('0'),pp=product(r.product_id);lines.push({r,c,ret});receive.append(el('h3',productLabel(pp)+' | المتبقي: '+qty(r.quantity)+' | '+qty(r.quantity_kg)+' كجم'),grid(label('المستهلك في الفرز ('+pp.base_unit+')',c),label('مرتجع خام ('+pp.base_unit+')',ret)));});
     const outBox=el('div'),out=itemEditor(outBox),loss=num('0'),expenses=num('0','0.01'),rNotes=input(),preview=el('p','',{className:'ops-message'});
     function reconcile(){const consumed=lines.reduce((a,l)=>a+Number(l.c.value||0)*Number(l.r.kg_per_base),0),returned=lines.reduce((a,l)=>a+Number(l.ret.value||0)*Number(l.r.kg_per_base),0),output=out.rows.reduce((a,r)=>{const p=product(r.p.value);return a+Number(r.q.value||0)*fac(p,r.u.value)*Number(p?.kg_per_base||0);},0);preview.textContent='مستهلك: '+qty(consumed)+' كجم | مرتجع: '+qty(returned)+' كجم | ناتج: '+qty(output)+' كجم | فرق وزن: '+qty(consumed-output-Number(loss.value||0))+' كجم';}
     receive.append(el('h3','الأصناف الناتجة'),outBox,button('+ ناتج',()=>{out.add();reconcile();},msg),grid(label('الهالك بالكيلو',loss),label('تكاليف الدفعة (ريال)',expenses),label('ملاحظات',rNotes)),preview,button('اعتماد الدفعة',async()=>{const ins=lines.map(l=>({input_id:l.r.input_id,consumed:n(l.c),returned:n(l.ret)})).filter(l=>l.consumed+l.returned>0);if(!ins.length)throw Error('أدخل كمية مستهلكة أو مرتجعة');if(!confirm('اعتماد الدفعة وتحديث رصيد المخزون؟'))return;await rpc('receive_manufacturing',{p_order_id:o.id,p_inputs:ins,p_outputs:out.data(),p_loss_kg:n(loss),p_expenses:n(expenses),p_notes:rNotes.value||null});receive.hidden=true;activeOrder=null;await list();msg.textContent='تم اعتماد الدفعة وإضافة الناتج والمرتجع.';},msg),button('إغلاق النموذج',()=>{receive.hidden=true;activeOrder=null;},msg));receive.oninput=reconcile;reconcile();receive.scrollIntoView();
   }
   const issue=button('صرف الخام للتصنيع',async()=>{if(!confirm('خصم الخام من رصيد الموقع وإظهاره تحت التصنيع؟'))return;const id=await rpc('start_manufacturing',{p_source:Number(req(source,'اختر المصدر')),p_destination:Number(req(dest,'اختر وجهة الناتج')),p_kind:typ.value,p_processor:processor.value||null,p_notes:notes.value||null,p_items:raw.data()});raw.clear();raw.add();await list();msg.textContent='تم إصدار أمر التصنيع '+id;},msg);
   root.append(panel('صنف ناتج جديد (اختياري)',grid(label('الكود',newCode),label('اسم الصنف',newName),label('الوحدة الأساسية',newUnit),label('وزن الوحدة الصافي بالكيلو',newWeight),label('الباركود',newBarcode),label('التكلفة الأساسية',newCost),label('سعر البيع الأساسي',newPrice)),create,el('p','يُنشأ الصنف بدون رصيد. إذا كنت تكتب دفعة استلام، احفظ الصنف أولًا ثم أدخل كميات الدفعة.')),panel('صرف خام',grid(label('موقع الصرف',source),label('موقع استلام الناتج',dest),label('نوع العملية',typ),label('مكان/جهة التصنيع',processor),label('ملاحظات',notes)),rawBox,button('+ خام',()=>raw.add(),msg),issue,msg),receive,panel('الأوامر والمخزون تحت التصنيع',history));raw.add();await list();
 }
 const routes={unitsPage,manufacturingPage};
 document.querySelectorAll('.sidebar a[data-page]').forEach(a=>{const route=routes[a.dataset.page];if(route)a.addEventListener('click',()=>{if(!['admin','accountant'].includes(document.body.dataset.role))return;const root=document.getElementById(a.dataset.page);root.textContent='جاري التحميل...';route().catch(e=>root.textContent='تعذر التحميل: '+e.message);});});
}
