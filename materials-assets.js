import {isMaterial} from './product-import.js?v=20261230-4';
const el=(tag,text='',attrs={})=>{const e=document.createElement(tag);if(text!==null&&text!=='')e.textContent=text;Object.assign(e,attrs);return e};
const box=(...children)=>{const e=el('div','',{className:'ops-grid'});e.append(...children);return e};
const panel=(title,...children)=>{const e=el('section','',{className:'panel ops-panel'});e.append(el('h2',title),...children);return e};
const label=(title,c)=>{const e=el('label','',{className:'ops-field'});e.append(el('span',title),c);return e};
const inp=(type='text',attrs={})=>el('input','',{type,...attrs});
const select=(items,placeholder='اختر')=>{const e=el('select');if(placeholder)e.append(new Option(placeholder,''));for(const [v,t] of items)e.append(new Option(t,String(v)));return e};
const qty=x=>Number(x??0).toLocaleString('en',{maximumFractionDigits:3});
const money=x=>Number(x??0).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:2})+' ر.س';
const date=x=>x?new Date(x).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh',calendar:'gregory'}):'—';
const day=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x));
const txt=(x,label)=>{const s=x.value.trim();if(!s)throw Error(label+' مطلوب');return s};
const num=(x,min=0)=>{if(!x.value.trim()||!Number.isFinite(Number(x.value))||Number(x.value)<min)throw Error('أدخل كمية/قيمة صحيحة');return Number(x.value)};
const btn=(title,fn,status)=>{const b=el('button',title,{type:'button'});b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){status.textContent='تعذر التنفيذ: '+(e.message||e)}finally{b.disabled=false}};return b};
function table(headers,rows){
 const wrap=el('div','',{className:'ops-table'}),t=el('table','',{className:'products-table'}),h=t.createTHead().insertRow();for(const a of headers)h.append(el('th',a));
 const body=t.createTBody();for(const row of rows){const tr=body.insertRow();for(const val of row){const td=tr.insertCell();if(val instanceof Node)td.append(val);else td.textContent=String(val??'—')}}
 wrap.append(t);if(!rows.length)wrap.append(el('p','لا توجد سجلات.'));return wrap
}
const kinds={usage:'استهلاك الفرع',damage:'تالف مواد',promotion:'صرف لحملة أو عرض',packing:'صرف للتعبئة / التصنيع',count:'فرق جرد'};
const statuses={good:'سليم',maintenance:'يحتاج صيانة',damaged:'تالف',missing:'مفقود',retired:'مستبعد'};
const actionNames={created:'إضافة',updated:'تحديث عهدة/حالة',transfer:'تحويل',maintenance:'صيانة',count:'جرد أصل'};
const ctStatus={draft:'مسودة لدى العامل',submitted:'بانتظار المراجعة',approved:'معتمد'};
const categoryList=['تلاجات','موازين','أجهزة كاشير','كاميرات','أثاث','أجهزة تكييف','معدات أخرى'];

export function installMaterialsAssets(db,fetchAll,refreshProducts){
 const rpc=async(name,args={})=>{const r=await db.rpc(name,args);if(r.error)throw r.error;return r.data};
 const all=async(name,query)=>{const r=await fetchAll(()=>query(db.from(name).select('*')).order('id'));if(r.error)throw r.error;return r.data};
 const allRpc=async(name,args,sort)=>{const r=await fetchAll(()=>db.rpc(name,args).order(sort));if(r.error)throw r.error;return r.data};
 let viewGeneration=0;
 async function materialsPage(root){
   const msg=el('p','',{className:'ops-message',role:'status'}), balances=el('div'), countList=el('div'), countDetail=el('div'), history=el('div'),summary=el('div');
   const [products,branches,units]=await Promise.all([all('products',q=>q),all('branches',q=>q),all('product_units',q=>q)]);
   const mats=products.filter(p=>p.active&&isMaterial(p.category)),activeBranches=branches.filter(b=>b.active);
   const branch=select(activeBranches.map(b=>[b.id,b.name]),'كل الفروع – للتقرير'),p=select(mats.map(m=>[m.id,m.name+' | '+m.code])),u=select([]),amount=inp('number',{min:0.001,step:0.001}),type=select(Object.entries(kinds).filter(([k])=>k!=='count'),''),
     notes=inp(),campaign=inp(),basePreview=el('p','',{className:'ops-note'}),from=inp('date'),to=inp('date'),campaignFilter=inp(),histType=select([['all','كل الحركات'],['known','صرف مسجل'],['count','تسويات الجرد']],'');
   let rows=[],request=null,loading=0;
   const branchName=id=>branches.find(b=>String(b.id)===String(id))?.name||String(id);
   const product=id=>products.find(b=>String(b.id)===String(id));
   function fillUnits(){const pp=product(p.value);u.replaceChildren(...(pp?[{unit:pp.base_unit,factor:1},...units.filter(x=>String(x.product_id)===String(pp.id))].map(x=>new Option(x.unit+' × '+x.factor,x.unit)):[]));preview()}
   function preview(){const pp=product(p.value),factor=u.value===pp?.base_unit?1:Number(units.find(x=>String(x.product_id)===p.value&&x.unit===u.value)?.factor||0);basePreview.textContent=pp?qty(Number(amount.value||0)*factor)+' '+pp.base_unit+' (كمية أساسية)':''}
   p.onchange=fillUnits;u.onchange=amount.oninput=preview;
   const save=btn('تسجيل صرف وخصم الرصيد',async()=>{
    const payload={p_branch_id:Number(txt(branch,'الفرع')),p_product_id:Number(txt(p,'المادة')),p_unit:txt(u,'الوحدة'),p_quantity:num(amount,.001),p_kind:type.value,p_notes:txt(notes,'السبب'),p_campaign:campaign.value.trim()||null};
    if(payload.p_kind==='promotion'&&!payload.p_campaign)throw Error('اكتب اسم العرض أو الحملة');
    if(!confirm('اعتماد صرف المادة من رصيد الفرع؟'))return;
    const key=JSON.stringify(payload);if(!request||request.key!==key)request={key,id:crypto.randomUUID()};
    await rpc('record_material_usage',{...payload,p_request_id:request.id});request=null;amount.value='';notes.value='';preview();msg.textContent='تم تسجيل الصرف. لا تعد إدخاله في الجرد كصرف منفصل.';
    await reload();await refreshProducts();
   },msg);
   async function loadCounts(){
    const list=await allRpc('get_material_stocktakes',{},'stocktake_id');
    countList.replaceChildren(table(['الجرد','الفرع','العامل','التاريخ','الحالة','مراجعة'],list.filter(s=>!branch.value||String(s.branch_id)===branch.value).reverse().map(s=>[s.stocktake_id,s.branch_name,s.employee_name,s.count_date,ctStatus[s.status]||s.status,btn('التفاصيل',()=>review(s),msg)])));
   }
   async function review(s){
    const d=await allRpc('admin_get_stocktake_items',{p_stocktake_id:s.stocktake_id},'product_id');
    const counted=d.filter(x=>x.is_counted);
    const reason=inp(),offer=inp();
    const detail=panel('جرد مواد #'+s.stocktake_id+' — '+s.branch_name,el('p','تم عد '+counted.length+' من '+d.length+' مادة. المواد غير المعدودة لا تتغير.'),table(['المادة','الوحدة','المتوقع عند البدء','الفعلي','الفرق'],d.map(r=>[r.product_name,r.product_unit,qty(r.expected_quantity),r.is_counted?qty(r.counted_quantity):'لم يعد',r.is_counted?qty(r.difference):'—'])));
    if(s.status==='submitted'){
     detail.append(box(label('سبب الاعتماد / إعادة الجرد',reason),label('العرض أو الحملة (اختياري)',offer)),el('p','التسوية تغيّر رصيد المواد المعدودة فقط، والنقص يسجل فرق جرد وليس استهلاكًا مؤكدًا.',{className:'ops-note'}),btn('اعتماد وتسوية رصيد المواد',async()=>{if(!confirm('اعتماد فرق الجرد وتحديث الرصيد؟'))return;await rpc('approve_material_stocktake',{p_stocktake_id:s.stocktake_id,p_notes:txt(reason,'ملاحظة الاعتماد'),p_campaign:offer.value.trim()||null});countDetail.replaceChildren();msg.textContent='تم اعتماد جرد المواد';await reload();await refreshProducts()},msg),btn('إعادة فتح لإعادة العد',async()=>{if(!confirm('سيتم حفظ العد السابق في سجل التدقيق، ومسح العد الحالي وتحديث لقطة الرصيد. أعد إرسال الرابط للعامل.'))return;await rpc('reopen_material_stocktake',{p_stocktake_id:s.stocktake_id,p_notes:txt(reason,'سبب إعادة الجرد')});countDetail.replaceChildren();msg.textContent='تم إعادة فتح الجرد';await reload()},msg));
    }
    countDetail.replaceChildren(detail);countDetail.scrollIntoView({behavior:'smooth',block:'nearest'});
   }
   function report(){
    if(from.value&&to.value&&from.value>to.value){msg.textContent='فترة التاريخ غير صحيحة';return;}
    const filtered=rows.filter(r=>(!branch.value||String(r.branch_id)===branch.value)&&(!from.value||day(r.created_at)>=from.value)&&(!to.value||day(r.created_at)<=to.value)&&(!campaignFilter.value.trim()||String(r.campaign||'').includes(campaignFilter.value.trim()))&&(histType.value==='all'||(histType.value==='count'?r.kind==='count':r.kind!=='count')));
    const groups=new Map();let knownCost=0,shortCost=0,extraCost=0;
    for(const r of filtered){const k=r.branch_id+':'+r.product_id;const a=groups.get(k)||{r,used:0,short:0,extra:0,cost:0};const q=Number(r.quantity_delta);if(r.kind==='count'){a.short+=Math.max(-q,0);a.extra+=Math.max(q,0);shortCost+=Math.max(-q,0)*Number(r.unit_cost);extraCost+=Math.max(q,0)*Number(r.unit_cost)}else{a.used-=q;knownCost-=q*Number(r.unit_cost)}a.cost-=q*Number(r.unit_cost);groups.set(k,a)}
    summary.replaceChildren(el('p','صرف مسجل: '+money(knownCost)+' | نقص الجرد: '+money(shortCost)+' | زيادة الجرد: '+money(extraCost),{className:'ops-message'}),table(['الفرع','المادة','الوحدة','صرف مسجل','نقص جرد','زيادة جرد','صافي قيمة الخروج (تقديري)'],[...groups.values()].map(a=>[branchName(a.r.branch_id),product(a.r.product_id)?.name||a.r.product_id,product(a.r.product_id)?.base_unit,qty(a.used),qty(a.short),qty(a.extra),money(a.cost)])));
    history.replaceChildren(table(['التاريخ','الفرع','المادة','الحركة','التغير بالأساس','المتوقع','الفعلي','العرض','ملاحظات'],filtered.slice().reverse().map(r=>[date(r.created_at),branchName(r.branch_id),product(r.product_id)?.name||r.product_id,kinds[r.kind],qty(r.quantity_delta),r.expected_quantity??'—',r.counted_quantity??'—',r.campaign||'—',r.notes])));
   }
   async function reload(){
    const seq=++loading;const b=branch.value;
    const [stock,m]=await Promise.all([b?allRpc('get_material_balances',{p_branch_id:Number(b)},'product_id'):Promise.resolve([]),all('material_movements',q=>q)]);
    if(seq!==loading)return;
    rows=m;
    balances.replaceChildren(b?table(['المادة','التصنيف','الوحدة','الرصيد','حد الطلب','الحالة','قيمة المخزون التقديرية'],stock.map(x=>[x.product_name,x.category,x.base_unit,qty(x.quantity),qty(x.reorder_level),Number(x.quantity)<=Number(x.reorder_level)?el('span','يحتاج طلب',{className:'v4-bad'}):el('span','متاح',{className:'v4-ok'}),money(Number(x.quantity)*Number(x.unit_cost))])):el('p','اختر الفرع لعرض رصيد المواد.'));
    report();await loadCounts();
   }
   for(const f of [from,to,campaignFilter,histType])f.onchange=report;
   branch.onchange=()=>{countDetail.replaceChildren();reload().catch(e=>msg.textContent=e.message)};
   root.replaceChildren(el('h1','مواد التغليف والدعاية'),el('p','تُشترى وتُنقل كالأصناف العادية، لكن لا تدخل البيع أو جرد التمور. حدّد تصنيف «تغليف» أو «دعاية» في بطاقة الصنف.',{className:'ops-note'}),msg,panel('رصيد المواد',box(label('الموقع',branch),btn('تحديث',reload,msg)),balances),panel('صرف مواد',box(label('المادة',p),label('وحدة الصرف',u),label('الكمية',amount),label('نوع الصرف',type),label('اسم العرض / الحملة',campaign),label('السبب أو مرجع التصنيع',notes)),basePreview,save),panel('جرد مواد الفروع',el('p','العامل يفتح رابط الجرد المعتاد ويختار «جرد التغليف والدعاية». أوقف حركات المواد خلال العد حتى اعتماد الإدارة.'),countList,countDetail),panel('تقرير الاستهلاك والتسويات',box(label('من تاريخ',from),label('إلى تاريخ',to),label('الحملة',campaignFilter),label('نوع الحركة',histType)),summary,history));
   if(!mats.length){save.disabled=true;msg.textContent='لا توجد مواد مسجلة بعد. أضفها من الأصناف عندما تصبح القائمة جاهزة.';}
   if(activeBranches.length)branch.value=String(activeBranches[0].id);
   fillUnits();await reload();
 }
 async function assetsPage(root){
  const msg=el('p','',{className:'ops-message',role:'status'}),list=el('div'),detail=el('div'),events=el('div');
  const branches=await all('branches',q=>q),active=branches.filter(b=>b.active);
  const branchOptions=active.map(b=>[b.id,b.name]),location=select(branchOptions),name=inp(),cat=select(categoryList.map(x=>[x,x])),serial=inp(),cust=inp(),purchase=inp('date'),cost=inp('number',{min:0,step:.01}),condition=select(Object.entries(statuses),''),note=inp();
  const filter=select([['all','كل الفروع'],...branches.map(b=>[b.id,b.name])],''),filterStatus=select([['all','كل الحالات'],...Object.entries(statuses)],''),search=inp();
  const lookup=id=>branches.find(b=>String(b.id)===String(id))?.name||String(id);
  let assets=[],logs=[];
  function render(){
   let q=search.value.trim().toLowerCase();let filtered=assets.filter(a=>(filter.value==='all'||String(a.branch_id)===filter.value)&&(filterStatus.value==='all'||a.condition===filterStatus.value)&&(!q||[a.name,a.code,a.serial_number,a.custodian].join(' ').toLowerCase().includes(q)));
   list.replaceChildren(el('p','عدد الأصول في العرض: '+filtered.length),table(['رقم العهدة','الجهاز','النوع','الفرع','المسؤول','الحالة','آخر جرد','إدارة'],filtered.map(a=>{const last=logs.filter(e=>String(e.asset_id)===String(a.id)&&e.action==='count').at(-1);return [a.code,a.name,a.category,lookup(a.branch_id),a.custodian||'—',statuses[a.condition],last?(last.found?'موجود':'غير موجود')+' | '+date(last.created_at):'لم يجرد',btn('فتح الأصل',()=>open(a),msg)]})));
  }
  async function reload(){[assets,logs]=await Promise.all([all('assets',q=>q),all('asset_events',q=>q)]);render()}
  const create=btn('تسجيل الأصل',async()=>{const payload={p_name:txt(name,'اسم الجهاز'),p_category:txt(cat,'النوع'),p_serial_number:serial.value.trim()||null,p_branch_id:Number(txt(location,'الفرع')),p_custodian:cust.value.trim()||null,p_purchase_date:purchase.value||null,p_purchase_cost:cost.value!==''?num(cost):null,p_condition:condition.value,p_notes:note.value.trim()||null};await rpc('create_asset',payload);for(const i of [name,serial,cust,purchase,cost,note])i.value='';msg.textContent='تم تسجيل الأصل برقم عهدة تلقائي';await reload()},msg);
  function open(a){
   const target=select(branchOptions),who=inp('text',{value:a.custodian||''}),state=select(Object.entries(statuses),''),op=select(Object.entries(actionNames).filter(([k])=>k!=='created'),''),
     expense=inp('number',{step:.01,min:0}),found=select([['yes','موجود'],['no','غير موجود']],'اختر'),remarks=inp();
   target.value=String(a.branch_id);state.value=a.condition;
   let targetField=label('الفرع المستلم',target),whoField=label('المسؤول',who),stateField=label('الحالة',state),expenseField=label('تكلفة الصيانة (اختياري)',expense),foundField=label('هل الأصل موجود؟',found);
   function fields(){targetField.hidden=op.value!=='transfer';whoField.hidden=op.value==='count';stateField.hidden=op.value==='transfer'||(op.value==='count'&&found.value!=='yes');expenseField.hidden=op.value!=='maintenance';foundField.hidden=op.value!=='count'}
   op.onchange=found.onchange=fields;fields();
   const submit=btn('حفظ الحركة',async()=>{if(!confirm('تسجيل حركة الأصل؟'))return;const isCount=op.value==='count';await rpc('asset_action',{p_asset_id:a.id,p_expected_updated_at:a.updated_at,p_action:op.value,p_branch_id:op.value==='transfer'?Number(txt(target,'الفرع المستلم')):null,p_custodian:isCount?null:who.value.trim()||null,p_condition:op.value==='transfer'||(isCount&&found.value!=='yes')?null:state.value,p_expense:op.value==='maintenance'&&expense.value!==''?num(expense):null,p_found:isCount?txt(found,'وجود الأصل')==='yes':null,p_notes:txt(remarks,'الملاحظات')});msg.textContent=isCount?'تم تسجيل نتيجة الجرد دون تعديل الموقع أو العهدة':'تم حفظ حركة الأصل';await reload();open(assets.find(x=>String(x.id)===String(a.id)))},msg);
   detail.replaceChildren(panel(a.code+' — '+a.name,el('p','الفرع: '+lookup(a.branch_id)+' | المسؤول: '+(a.custodian||'—')+' | الحالة: '+statuses[a.condition]+' | الرقم التسلسلي: '+(a.serial_number||'—')),el('p','تاريخ الشراء: '+(a.purchase_date||'غير مسجل')+' | التكلفة: '+(a.purchase_cost==null?'غير مسجلة':money(a.purchase_cost))),box(label('نوع الحركة',op),targetField,whoField,stateField,expenseField,foundField,label('الملاحظات / السبب',remarks)),submit,el('p','الجرد يوثق الوجود والحالة الفعلية فقط. تسوية حالة الأصل أو نقله تحتاج حركة مستقلة.',{className:'ops-note'}),table(['التاريخ','الحركة','من','إلى/الموقع','الحالة أو نتيجة الجرد','تكلفة الصيانة','السبب'],logs.filter(e=>String(e.asset_id)===String(a.id)).reverse().map(e=>[date(e.created_at),actionNames[e.action],e.previous_branch_id?lookup(e.previous_branch_id):'—',lookup(e.branch_id),e.action==='count'?(e.found?'موجود: ':'غير موجود: ')+statuses[e.observed_condition]:statuses[e.after_data?.condition]||'—',e.expense==null?'—':money(e.expense),e.notes||'—']))));
   detail.scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  filter.onchange=filterStatus.onchange=search.oninput=render;
  root.replaceChildren(el('h1','الأصول والعُهد'),el('p','سجل كل جهاز كعهدة منفصلة. التسجيل اختياري ويمكن استكماله لاحقًا دون التأثير في المخزون.',{className:'ops-note'}),msg,panel('تسجيل جهاز أو عهدة',box(label('اسم الأصل',name),label('النوع',cat),label('الرقم التسلسلي (اختياري)',serial),label('الفرع',location),label('الموظف المسؤول',cust),label('تاريخ الشراء (اختياري)',purchase),label('تكلفة الشراء (اختياري)',cost),label('الحالة',condition),label('ملاحظات',note)),create),panel('سجل الأصول',box(label('الفرع',filter),label('الحالة',filterStatus),label('بحث بالاسم / الرقم / المسؤول',search),btn('تحديث القائمة',reload,msg)),list),detail);
  await reload();
 }
 const routes={materialsPage,assetsPage};
 document.querySelectorAll('.sidebar a[data-page]').forEach(a=>{if(routes[a.dataset.page])a.addEventListener('click',()=>{if(!['admin','accountant'].includes(document.body.dataset.role))return;const root=document.getElementById(a.dataset.page);root.textContent='جاري التحميل…';routes[a.dataset.page](root).catch(e=>root.textContent='تعذر التحميل: '+(e.message||e))})});
}
