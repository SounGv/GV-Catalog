(()=>{
 'use strict';
 const style=document.createElement('style');
 style.textContent=`
 #labelTool{margin:16px 0;border-top:2px solid var(--green);padding:16px 0;letter-spacing:0}#labelTool h2{font-size:18px;margin:0 0 16px}.label-controls{display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin-bottom:14px}.label-controls label{display:grid;gap:5px;font-size:12px}.label-controls input,.label-controls select{height:44px;padding:8px;border:1px solid var(--line);border-radius:4px;max-width:100%}.label-controls input[type=number]{width:100px}.label-controls button{min-height:44px;padding:8px 16px;border:0;border-radius:4px;background:var(--green);color:white}.label-controls button:disabled{opacity:.5;cursor:not-allowed}.label-grid{overflow:auto;max-height:450px}.label-grid table{min-width:850px}.label-grid input[type=text]{width:100%;min-width:180px;padding:8px}.label-grid input[type=number]{width:78px;padding:8px}.label-grid input[type=checkbox]{width:20px;height:20px}#labelStatus{margin:12px 0;white-space:pre-line}#labelPreview{overflow:auto;padding:14px 0;background:#edf0f2;max-height:440px}.jm-roll{background:white;margin:auto;box-sizing:border-box;color:#000;letter-spacing:0;font-family:Arial,sans-serif}.jm-label-row{display:grid;grid-template-columns:50mm 50mm;height:30mm;break-after:page}.jm-label-row:last-child{break-after:auto}.jm-label{width:50mm;height:30mm;padding:4mm 4mm 2mm;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;outline:1px dashed #bcc3c7;outline-offset:-1px;overflow:hidden}.jm-title,.jm-detail,.jm-digits{display:block;max-width:42mm;text-align:center;white-space:nowrap;overflow:hidden;line-height:1.1}.jm-title{font-size:10pt;font-weight:800}.jm-detail{font-size:7.5pt;font-weight:700;margin:.5mm 0 .7mm}.jm-digits{font-size:9.5pt;font-weight:700;margin-top:.5mm;font-variant-numeric:tabular-nums}.jm-label svg{display:block;flex:0 0 auto;max-width:40mm}#labelPrintDocument{display:none}`;
 document.head.append(style);
 const host=document.createElement('section');host.id='labelTool';host.hidden=true;
 host.innerHTML=`<h2>สติกเกอร์สินค้า 50 × 30 มม. · 2 ดวง/แถว</h2>
 <div class="label-controls"><label>สาขา<select id="labelBranch"></select></label><label>ค้นหารุ่น / บาร์โค้ด<input id="labelSearch" type="search"></label><button id="labelAll">เลือกทั้งหมด</button><button id="labelNone">ล้างการเลือก</button></div>
 <div class="bc-legend"><span><i></i> แถวสีแดง = ต้องเปลี่ยนบาร์โค้ด (บาร์โค้ดลูกค้าไม่เท่าบาร์โค้ดหลักใน Catalog)</span><span><i class="amber"></i> เหลือง = เช็กรุ่นใน Catalog ไม่ได้</span><span>· ต้องเปลี่ยน <b id="labelBcCount">0</b> รุ่น</span></div>
 <div class="label-grid"><table><thead><tr><th>พิมพ์</th><th>ITEM_CODE</th><th>ชื่อรุ่น</th><th>รายละเอียด / สี</th><th>ดวง</th></tr></thead><tbody id="labelItems"></tbody></table></div>
 <details><summary>ตั้งค่ากระดาษและตำแหน่งพิมพ์</summary><div class="label-controls">
 <label>ช่องว่างกลาง (มม.)<input id="labelGap" type="number" min="0" max="10" step="0.1" value="0"></label>
 <label>ขอบซ้าย (มม.)<input id="labelLeft" type="number" min="0" max="10" step="0.1" value="3"></label>
 <label>ขอบขวา (มม.)<input id="labelRight" type="number" min="0" max="10" step="0.1" value="3"></label>
 <label>ปรับตำแหน่งเนื้อหา (มม.)<input id="labelY" type="number" min="-2" max="2" step="0.1" value="0"></label>
 <label>ความสูงต่อแถว (มม.)<select id="labelPitch"><option value="30">30 · ไดรเวอร์ตั้ง Gap 3 มม. แล้ว (แนะนำ)</option><option value="33">33 · ไดรเวอร์ไม่ได้ตั้ง Gap (กระดาษต่อเนื่อง)</option></select></label>
 </div><p>หน้าพิมพ์ 106 × 30 มม. · สเกล 100% · ขอบ None · Gap ระหว่างแถวในไดรเวอร์ 3 มม.</p><p>ถ้าพิมพ์แล้วตัวหนังสือ <b>ค่อยๆ เลื่อนขึ้นทีละแถว / ข้ามดวง</b> แปลว่าความสูงต่อแถวไม่ตรงกับกระดาษ: ตั้ง Gap 3 มม. ในไดรเวอร์ (แบบ Labels with gaps) หรือเปลี่ยนช่อง "ความสูงต่อแถว" เป็น 33 แล้วกด "พิมพ์ทดสอบ" (3 แถว) ดูก่อน · ถ้าตำแหน่งเพี้ยนเท่ากันทุกแถว ใช้ช่อง "ปรับตำแหน่งเนื้อหา"</p></details>
 <label style="display:flex;align-items:center;gap:8px;min-height:44px;font-size:13px"><input id="labelSep" type="checkbox" checked style="width:20px;height:20px"> เว้น 1 แถวว่างเมื่อจบแต่ละรุ่น (ไว้เซ็นกำกับก่อนพิมพ์รุ่นต่อไป)</label><div id="labelStatus" role="status"></div><div class="label-controls"><button id="labelPreviewBtn">ตรวจตัวอย่าง</button><button id="labelPrintBtn">พิมพ์ที่เลือก</button><button id="labelTestBtn">พิมพ์ทดสอบ 3 แถว</button></div><div id="labelPreview"></div>`;
 document.getElementById('workPanels').append(host);
 const $=id=>document.getElementById(id);let report=null,items=[],overrides=new Map();
 function modelOf(desc){return(String(desc||'').match(/\b\d{5}(?:-?BOX|[A-Z]{1,2})?\b/i)||[])[0]||'';}
 function shortName(desc){
  const sku=(desc.match(/\b\d{5}(?:-?BOX|[A-Z]{1,2})?\b/i)||[])[0]||'';
  const color=(desc.match(/\b(Black|White|Purple|Grey|Gray|Silver|Blue|Green)\b/i)||[])[0]||'';
  const length=(desc.match(/\b\d+(?:\.\d+)?M\b/i)||[])[0]||'';
  const watt=(desc.match(/\b\d+W\b/i)||[])[0]||'';
  const capacity=(desc.match(/\b\d+mAh\b/i)||[])[0]||'';
  let kind='';
  if(/power\s*bank/i.test(desc))kind=`Power Bank ${capacity} ${watt}`;
  else if(/wall char[eg]/i.test(desc))kind=`Wall Charger ${watt}`;
  else if(/headphones/i.test(desc))kind=`${(desc.match(/HiTune\s+\w+/i)||[''])[0]} Headphones`;
  else if(/earbuds|airdots/i.test(desc))kind=`${(desc.match(/HiTune\s+\w+/i)||[''])[0]} Earbuds`;
  else if(/case/i.test(desc))kind=`Case ${(desc.match(/iPhone\s*\d+\s*(?:Pro|Air)?/i)||[''])[0]}`;
  else if(/Lightning/i.test(desc))kind=`Lightning to USB-C ${length}`;
  else if(/USB.*(?:cable|connector)/i.test(desc))kind=`${/USB.?C.*M to M/i.test(desc)?'USB-C to USB-C':'USB 2.0 to USB-C'} ${watt} ${length}`;
  // A model with no known product type still gets a readable line: the description without brand, model numbers, price and brackets.
  if(!kind.trim()){
   const words=desc.replace(/\([^)]*\)/g,' ').replace(/\bGV\s*\d*\.?\d*\b/gi,' ').replace(/\bUGREEN\b/gi,' ').replace(/\bCS\b/g,' ')
    .replace(/\b[A-Za-z]{1,3}\d{2,4}[A-Za-z]?\b/g,' ').replace(/\b\d{5}(?:-?BOX|[A-Z]{1,2})?\b/gi,' ').replace(/\s\d{2,4}\.?\s*$/,' ')
    .split(/\s+/).filter(Boolean);
   kind=words.slice(0,5).join(' ');
  }
  return {title:sku?`UGREEN ${sku.toUpperCase().replace(/-?BOX$/,'-BOX')}`:'',detail:[kind,color].filter(Boolean).join(' ').replace(/\s+/g,' ').trim()};
 }
 function rebuild(){
  const map=new Map();for(const b of report.branches){if($('labelBranch').value&&b.id!==$('labelBranch').value)continue;for(const r of b.rows){const k=/^\d+$/.test(String(r.item))?r.item:`${r.item} ${modelOf(r.desc)}`;if(!map.has(k))map.set(k,{code:String(r.item),desc:r.desc,qty:0,selected:true,...shortName(r.desc),conflict:false});const x=map.get(k);x.qty+=Number(r.unit);if(x.desc!==r.desc)x.conflict=true;}}
  items=[...map.values()].map(x=>Object.assign(x,overrides.get(`${$('labelBranch').value}:${x.code}`)||{}));$('labelPreview').replaceChildren();draw();
 }
 function draw(){const tbody=$('labelItems');let changed=0;tbody.replaceChildren();const q=$('labelSearch').value.toLowerCase();for(const x of items){if(!`${x.code} ${x.desc} ${x.title}`.toLowerCase().includes(q))continue;const row=document.createElement('tr');const cell=()=>{const td=document.createElement('td');row.append(td);return td;};const check=document.createElement('input');check.type='checkbox';check.checked=x.selected;check.setAttribute('aria-label',`พิมพ์ ${x.code}`);cell().append(check);check.onchange=()=>{x.selected=check.checked;save(x);};{const td=cell();td.textContent=x.code;const st=GVBarcodeCheck.status(GVBarcodeCheck.skuOf('Jaymart',x.code)||modelOf(x.desc),x.code);if(st==="change")changed++;row.className=GVBarcodeCheck.rowClass(st);td.insertAdjacentHTML("beforeend",GVBarcodeCheck.tagHtml(st));}
   for(const key of ['title','detail','qty']){const input=document.createElement('input');input.type=key==='qty'?'number':'text';input.value=x[key];input.min='0';input.step='1';input.title=x.desc;input.setAttribute('aria-label',`${key} ${x.code}`);cell().append(input);input.onchange=()=>{x[key]=key==='qty'?Number(input.value):input.value.trim();save(x);};}tbody.append(row);}const bc=$('labelBcCount');if(bc)bc.textContent=changed;status();}
 function save(x){overrides.set(`${$('labelBranch').value}:${x.code}`,{title:x.title,detail:x.detail,qty:x.qty,selected:x.selected});$('labelPreview').replaceChildren();status();}
 function status(message){const selected=items.filter(x=>x.selected);$('labelStatus').textContent=message||`${selected.length} รุ่น · ${selected.reduce((n,x)=>n+x.qty,0)} ดวง`;}
 function config(){const read=id=>{const e=$(id);if(!e.checkValidity()||e.value==='')throw Error('ตรวจสอบค่าระยะกระดาษ');return Number(e.value);};return {gap:read('labelGap'),left:read('labelLeft'),right:read('labelRight'),y:read('labelY'),pitch:Number($('labelPitch').value)||30};}
 function build(test=false){
  const selected=items.filter(x=>x.selected&&x.qty!==0);if(!selected.length)throw Error('เลือกรุ่นและจำนวนก่อนพิมพ์');
  // A placeholder item code such as "Addnew" is not a barcode: print the model's Jaymart code saved in the Catalog, else its main barcode (GTIN)
  for(const x of selected){if(!/^\d+$/.test(x.code)){const m=modelOf(x.desc)||modelOf(x.title),g=GVBarcodeCheck.retailerCodeOf('Jaymart',m)||GVBarcodeCheck.gtinOf(m);if(!g)throw Error(`รหัส ${x.code} ไม่ใช่บาร์โค้ด และหาบาร์โค้ดหลักของรุ่น ${x.title} ใน Catalog ไม่ได้ - ใส่ตัวเลขบาร์โค้ดในช่อง ITEM_CODE หรือเอาออกจากการเลือก`);x.barcode=g;}else x.barcode=x.code;}
  for(const x of selected){if(!Number.isSafeInteger(x.qty)||!Number.isSafeInteger(x.qty)||x.qty<0||!x.title)throw Error(`ตรวจสอบชื่อรุ่นหรือจำนวนของรหัส ${x.code} (ช่องชื่อรุ่นว่าง หรือจำนวนไม่ถูกต้อง)`);}
  const total=selected.reduce((n,x)=>n+x.qty,0);if(total>20000)throw Error('จำนวนเกิน 20,000 ดวง กรุณาแบ่งพิมพ์');
  const cfg=config(),roll=document.createElement('div');roll.className='jm-roll';roll.style.width=`${100+cfg.gap+cfg.left+cfg.right}mm`;roll.style.padding=`0 ${cfg.right}mm 0 ${cfg.left}mm`;
  let count=0,slot=0,row;
  const sep=$('labelSep').checked&&!test,newRow=()=>{row=document.createElement('div');row.className='jm-label-row';row.style.columnGap=cfg.gap+'mm';row.style.height=cfg.pitch+'mm';row.style.alignItems='start';roll.append(row);},blank=()=>{const b=document.createElement('div');b.className='jm-label jm-blank';row.append(b);slot++;};
  for(const [xi,x] of selected.entries()){for(let i=0;i<x.qty;i++){if(test&&count>=6)break;if(slot%2===0)newRow();const l=document.createElement('div');l.className='jm-label';l.style.paddingTop=`${4+cfg.y}mm`;l.style.paddingBottom=`${2-cfg.y}mm`;for(const [cls,value] of [['jm-title',x.title],['jm-detail',x.detail]]){const e=document.createElement('div');e.className=cls;e.textContent=value;l.append(e);}const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');l.append(svg);JsBarcode(svg,x.barcode,{format:'CODE128',width:2,height:76,displayValue:false,margin:20,marginTop:0,marginBottom:0});const w=parseFloat(svg.getAttribute('width'));svg.setAttribute('viewBox',`0 0 ${w} 76`);svg.style.width=Math.min(w*.125,40)+'mm';svg.style.height='9.5mm';const digits=document.createElement('div');digits.className='jm-digits';digits.textContent=x.barcode;l.append(digits);row.append(l);count++;slot++;}
   // after a model: finish its last row, leave one empty row, then start the next model on a fresh row
   if(sep&&xi<selected.length-1){if(slot%2===1)blank();newRow();blank();blank();}
  }
  return {roll,cfg,count};
 }
 function fitLabel(label){
  const maxWidth=42*96/25.4;
  for(const e of label.querySelectorAll('.jm-title,.jm-detail,.jm-digits')){const min=e.classList.contains('jm-detail')?7:e.classList.contains('jm-title')?8.5:9;let size=parseFloat(getComputedStyle(e).fontSize);while(e.scrollWidth>maxWidth+.5&&size>min){size=Math.max(min,size-.25);e.style.fontSize=size+'px';}if(e.scrollWidth>maxWidth+.5){e.style.whiteSpace='normal';e.style.overflowWrap='anywhere';e.style.maxHeight='2.2em';}}
  for(let i=0;i<24&&label.scrollHeight>label.clientHeight;i++){const detail=label.querySelector('.jm-detail'),title=label.querySelector('.jm-title'),digits=label.querySelector('.jm-digits'),svg=label.querySelector('svg');if(parseFloat(getComputedStyle(detail).fontSize)>7)detail.style.fontSize=(parseFloat(getComputedStyle(detail).fontSize)-.25)+'px';else if(parseFloat(getComputedStyle(title).fontSize)>8.5)title.style.fontSize=(parseFloat(getComputedStyle(title).fontSize)-.25)+'px';else if(parseFloat(getComputedStyle(digits).fontSize)>9)digits.style.fontSize=(parseFloat(getComputedStyle(digits).fontSize)-.25)+'px';else svg.style.height=Math.max(8,parseFloat(svg.style.height)-.25)+'mm';}
  const box=label.getBoundingClientRect();for(const e of label.children){const r=e.getBoundingClientRect();if(r.left<box.left-.5||r.right>box.right+.5||r.top<box.top-.5||r.bottom>box.bottom+.5)throw Error('ข้อความยาวเกินพื้นที่ กรุณาย่อชื่อก่อนพิมพ์');}
 }
 function preview(test=false){const result=build(test);$('labelPreview').replaceChildren(result.roll);for(const l of result.roll.querySelectorAll('.jm-label:not(.jm-blank)'))fitLabel(l);status(`${result.count} ดวง · ${result.roll.children.length} แถว · หน้ากระดาษ ${100+result.cfg.gap+result.cfg.left+result.cfg.right} × ${result.cfg.pitch} มม.`);return result;}
 function clean(){document.getElementById('labelPrintDocument')?.remove();document.getElementById('labelPrintStyle')?.remove();}
 async function print(test){try{clean();const {roll,cfg}=preview(test);await document.fonts.ready;const doc=document.createElement('div');doc.id='labelPrintDocument';doc.append(roll.cloneNode(true));const css=document.createElement('style');css.id='labelPrintStyle';css.textContent=`@page{size:${100+cfg.gap+cfg.left+cfg.right}mm ${cfg.pitch}mm;margin:0}@media print{html,body{margin:0!important;padding:0!important;background:white!important}body>:not(#labelPrintDocument){display:none!important}#labelPrintDocument{display:block!important}.jm-label{outline:0}.jm-roll{margin:0!important}.jm-label-row{break-inside:avoid}.jm-label-row:last-child{break-after:auto}}`;document.head.append(css);document.body.append(doc);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));window.print();if(!test)window.dispatchEvent(new CustomEvent('jaymart-labels-printed',{detail:{branch:$('labelBranch').value||''}}));}catch(e){clean();status(e.message);}}
 window.addEventListener('afterprint',clean);
 // Printer calibration is per computer: remember it so staff set it once.
 for(const id of ['labelPitch','labelY','labelGap','labelLeft','labelRight']){const e=$(id);try{const v=localStorage.getItem('gv-jm-label-'+id);if(v!==null)e.value=v;}catch{}e.addEventListener('change',()=>{try{localStorage.setItem('gv-jm-label-'+id,e.value);}catch{}});}
 window.addEventListener('jaymart-order-ready',e=>{report=e.detail;overrides.clear();$('labelBranch').replaceChildren(new Option('ทุกสาขา',''),...report.branches.map(b=>new Option(`${b.id} · ${b.inputName}`,b.id)));rebuild();});
 $('orderFile').addEventListener('change',()=>{report=null;items=[];clean();});
 GVBarcodeCheck.load().then(()=>draw());$('labelBranch').onchange=rebuild;$('labelSearch').oninput=draw;
 $('labelAll').onclick=()=>{items.forEach(x=>{x.selected=true;save(x);});draw();};$('labelNone').onclick=()=>{items.forEach(x=>{x.selected=false;save(x);});draw();};
 $('labelPreviewBtn').onclick=()=>{try{preview();}catch(e){$('labelPreview').replaceChildren();status(e.message);}};$('labelPrintBtn').onclick=()=>print(false);$('labelTestBtn').onclick=()=>print(true);
})();
