import{r as e}from"./rolldown-runtime-XKyaHtl9.js";import{Ji as t,K as n,Tt as r,r as i}from"./vendor-icons-DfsjxQ9T.js";import{f as a,m as o,p as s}from"./index-Bnoy4t5n.js";import{r as c}from"./SettingsContext-BNVjTkg6.js";import{n as l}from"./vendor-react-d8bJqd0W.js";var u=e(t(),1);async function d(e,t,n=e.copies||1){let r=t.lot?JSON.stringify({type:`lot`,code:t.lot.code,item:t.item.sku,exp:t.lot.expiresAt}):JSON.stringify({type:`item`,sku:t.item.sku,bar:t.item.barcode}),i=``;(e.symbology===`qr`||e.symbology===`both`)&&(i=await o(r,120));let a=t.lot?t.lot.code:t.item.barcode||t.item.sku,c=e.symbology===`code128`||e.symbology===`both`?s(a,{height:e.heightMm<=25?24:32,displayValue:!0}):``,l=document.createElement(`iframe`);l.style.position=`fixed`,l.style.right=`0`,l.style.bottom=`0`,l.style.width=`0`,l.style.height=`0`,l.style.border=`0`,document.body.appendChild(l);let u=l.contentWindow?.document;if(!u)throw document.body.removeChild(l),Error(`No se pudo inicializar el driver de impresión de etiquetas.`);let d=e=>{if(!e)return`--`;let t=new Date(e);return`${String(t.getDate()).padStart(2,`0`)}/${String(t.getMonth()+1).padStart(2,`0`)}/${t.getFullYear()}`},f=t.lot?.expiresAt?d(t.lot.expiresAt):void 0,p=t.lot?.producedAt?d(t.lot.producedAt):d(new Date().toISOString()),m=``;for(let r=0;r<n;r++)m+=`
      <div class="label-page">
        ${e.customHeader?`<div class="label-header">${e.customHeader}</div>`:``}

        <div class="label-title">${t.item.name}</div>

        <div class="label-body">
          <div class="label-details">
            ${e.fields.showBranchName&&t.branchName?`<div class="meta-row"><strong>SEDE:</strong> ${t.branchName}</div>`:``}
            ${e.fields.showSkuBarcode?`<div class="meta-row"><strong>SKU:</strong> ${t.item.sku}</div>`:``}
            ${e.fields.showLotCode&&t.lot?`<div class="meta-row"><strong>LOTE:</strong> ${t.lot.code}</div>`:``}
            ${e.fields.showProductionDate?`<div class="meta-row"><strong>ELAB:</strong> ${p}</div>`:``}
            ${e.fields.showExpiryDate&&f?`<div class="meta-row meta-alert"><strong>VENCE:</strong> ${f}</div>`:``}
            ${e.fields.showPriceOrCost?`<div class="meta-row"><strong>COSTO U:</strong> S/ ${(t.lot?.unitCost||t.item.costPerUnit||0).toFixed(2)}</div>`:``}
            ${e.fields.showResponsible&&t.responsibleName?`<div class="meta-row"><strong>RESP:</strong> ${t.responsibleName}</div>`:``}
          </div>

          ${i?`
            <div class="label-qr">
              <img src="${i}" alt="QR" />
            </div>
          `:``}
        </div>

        ${c?`
          <div class="label-barcode">
            ${c}
          </div>
        `:``}
      </div>
    `;let h=`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Etiquetas - ${t.item.name}</title>
        <style>
          @page {
            size: ${e.widthMm}mm ${e.heightMm}mm;
            margin: 0;
          }
          * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            background: #fff;
            color: #000;
          }
          .label-page {
            width: ${e.widthMm}mm;
            height: ${e.heightMm}mm;
            page-break-after: always;
            padding: 1.5mm 2mm;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            overflow: hidden;
          }
          .label-header {
            font-size: 6pt;
            font-weight: 800;
            letter-spacing: 0.5px;
            text-align: center;
            border-bottom: 0.5px solid #000;
            padding-bottom: 0.5mm;
            margin-bottom: 0.5mm;
            text-transform: uppercase;
          }
          .label-title {
            font-size: ${e.heightMm<=25?`7pt`:`8.5pt`};
            font-weight: 900;
            line-height: 1.1;
            text-align: left;
            margin-bottom: 0.8mm;
            max-height: 2.3em;
            overflow: hidden;
            text-transform: uppercase;
          }
          .label-body {
            display: flex;
            flex-direction: row;
            justify-content: space-between;
            align-items: flex-start;
            flex: 1;
            gap: 1.5mm;
          }
          .label-details {
            font-size: ${e.heightMm<=25?`5.5pt`:`6.5pt`};
            line-height: 1.25;
            flex: 1;
            font-family: monospace;
          }
          .meta-row {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .meta-alert {
            font-weight: bold;
            font-size: 1.05em;
          }
          .label-qr {
            width: ${e.heightMm<=25?`14mm`:`18mm`};
            height: ${e.heightMm<=25?`14mm`:`18mm`};
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .label-qr img {
            width: 100%;
            height: 100%;
            object-fit: contain;
          }
          .label-barcode {
            width: 100%;
            display: flex;
            justify-content: center;
            align-items: center;
            margin-top: 0.5mm;
          }
          .label-barcode svg {
            max-width: 100%;
            max-height: ${e.heightMm<=25?`6mm`:`9mm`};
          }
        </style>
      </head>
      <body>
        ${m}
      </body>
    </html>
  `;u.open(),u.write(h),u.close(),setTimeout(()=>{l.contentWindow?.focus(),l.contentWindow?.print(),setTimeout(()=>{document.body.contains(l)&&document.body.removeChild(l)},1500)},350)}var f=l(),p={"50x30":{w:50,h:30,label:`50 × 30 mm (Estándar Adhesivo Cocina)`},"40x25":{w:40,h:25,label:`40 × 25 mm (Frasco / Caja Compacta)`},"58x40":{w:58,h:40,label:`58 × 40 mm (Amplia / Lote con QR)`},custom:{w:50,h:30,label:`Personalizado (mm)`}},m=({item:e,lot:t,isOpen:s,onClose:l})=>{let{tenants:m,activeTenant:h}=c(),[g,_]=(0,u.useState)(`50x30`),[v,y]=(0,u.useState)(50),[b,x]=(0,u.useState)(30),[S,C]=(0,u.useState)(`both`),[w,T]=(0,u.useState)(1),[E,D]=(0,u.useState)(`GASTRO RESTAURANTE`),[O,k]=(0,u.useState)(!0),[A,j]=(0,u.useState)(!0),[M,N]=(0,u.useState)(!!t),[P,F]=(0,u.useState)(!0),[I,L]=(0,u.useState)(!0),[R,z]=(0,u.useState)(!0),[B,V]=(0,u.useState)(!1),[H,U]=(0,u.useState)(``),[W]=(0,u.useState)(()=>new Date().toLocaleDateString()),G=m.find(e=>e.id===h?.id)?.name||h?.name||`Sede Principal`,K=(0,u.useMemo)(()=>{let n=t?t.code:e.barcode||e.sku;return a(n,{height:b<=25?24:32})},[e,t,b]),q=e=>{_(e),e!==`custom`&&(y(p[e].w),x(p[e].h))};return(0,u.useEffect)(()=>{let n=!1,r=JSON.stringify(t?{t:`lot`,c:t.code,sku:e.sku,exp:t.expiresAt}:{t:`item`,sku:e.sku,b:e.barcode});return o(r,120).then(e=>{n||U(e)}),()=>{n=!0}},[e,t]),s?(0,f.jsx)(`div`,{className:`fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4`,children:(0,f.jsxs)(`div`,{className:`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl`,children:[(0,f.jsxs)(`div`,{className:`p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between`,children:[(0,f.jsxs)(`div`,{className:`flex items-center gap-3`,children:[(0,f.jsx)(`div`,{className:`p-2.5 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400`,children:(0,f.jsx)(r,{className:`w-6 h-6`})}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`h2`,{className:`text-xl font-black text-zinc-900 dark:text-white`,children:`Impresión de Etiquetas Adhesivas`}),(0,f.jsxs)(`p`,{className:`text-xs text-zinc-500 dark:text-zinc-400`,children:[e.name,` • SKU: `,(0,f.jsx)(`span`,{className:`font-mono font-semibold`,children:e.sku}),t&&(0,f.jsxs)(f.Fragment,{children:[` • Lote: `,(0,f.jsx)(`span`,{className:`font-mono font-semibold text-amber-500`,children:t.code})]})]})]})]}),(0,f.jsx)(`button`,{onClick:l,className:`p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors`,children:(0,f.jsx)(i,{className:`w-5 h-5`})})]}),(0,f.jsxs)(`div`,{className:`flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-8`,children:[(0,f.jsxs)(`div`,{className:`space-y-6`,children:[(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`Tamaño de Etiqueta (Preset)`}),(0,f.jsx)(`select`,{value:g,onChange:e=>q(e.target.value),className:`w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20`,children:Object.entries(p).map(([e,t])=>(0,f.jsx)(`option`,{value:e,children:t.label},e))}),g===`custom`&&(0,f.jsxs)(`div`,{className:`grid grid-cols-2 gap-3 mt-3`,children:[(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-[11px] text-zinc-500 block mb-1`,children:`Ancho (mm)`}),(0,f.jsx)(`input`,{type:`number`,value:v,onChange:e=>y(Number(e.target.value)),className:`w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm`})]}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-[11px] text-zinc-500 block mb-1`,children:`Alto (mm)`}),(0,f.jsx)(`input`,{type:`number`,value:b,onChange:e=>x(Number(e.target.value)),className:`w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm`})]})]})]}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`Código Gráfico (Simbología)`}),(0,f.jsx)(`div`,{className:`grid grid-cols-3 gap-2`,children:[{id:`both`,label:`Ambos (Barra + QR)`},{id:`code128`,label:`Solo Code128`},{id:`qr`,label:`Solo QR`}].map(e=>(0,f.jsx)(`button`,{type:`button`,onClick:()=>C(e.id),className:`py-2 px-2 text-xs font-semibold rounded-xl border transition-all ${S===e.id?`border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400`:`border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800`}`,children:e.label},e.id))})]}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`Campos Visibles en Etiqueta`}),(0,f.jsx)(`div`,{className:`grid grid-cols-2 gap-2 text-xs`,children:[{label:`Nombre Insumo`,checked:O,set:k},{label:`SKU / Código`,checked:A,set:j},{label:`Lote de Producción`,checked:M,set:N},{label:`Fecha Elaboración`,checked:P,set:F},{label:`Fecha Vencimiento`,checked:I,set:L},{label:`Nombre Sucursal`,checked:R,set:z},{label:`Costo Unitario`,checked:B,set:V}].map((e,t)=>(0,f.jsxs)(`label`,{className:`flex items-center gap-2 p-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-100 dark:border-zinc-800/60 cursor-pointer`,children:[(0,f.jsx)(`input`,{type:`checkbox`,checked:e.checked,onChange:t=>e.set(t.target.checked),className:`rounded text-amber-600 focus:ring-amber-500/20`}),(0,f.jsx)(`span`,{className:`text-zinc-700 dark:text-zinc-300`,children:e.label})]},t))})]}),(0,f.jsxs)(`div`,{className:`grid grid-cols-2 gap-3`,children:[(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`N° de Copias`}),(0,f.jsx)(`input`,{type:`number`,min:1,max:500,value:w,onChange:e=>T(Math.max(1,Number(e.target.value))),className:`w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-semibold`})]}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`Encabezado`}),(0,f.jsx)(`input`,{type:`text`,value:E,onChange:e=>D(e.target.value),className:`w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm`})]})]})]}),(0,f.jsxs)(`div`,{className:`flex flex-col items-center justify-center p-6 bg-zinc-100 dark:bg-zinc-950/60 rounded-2xl border border-zinc-200 dark:border-zinc-800`,children:[(0,f.jsxs)(`span`,{className:`text-xs font-bold uppercase tracking-wider text-zinc-400 mb-4 flex items-center gap-1.5`,children:[(0,f.jsx)(n,{className:`w-3.5 h-3.5`}),`Vista Previa en Escala (`,v,` × `,b,` mm)`]}),(0,f.jsxs)(`div`,{style:{width:`${v*5.5}px`,minHeight:`${b*5.5}px`},className:`bg-white text-black p-3.5 rounded-lg shadow-xl border border-zinc-300 flex flex-col justify-between font-sans select-none overflow-hidden`,children:[E&&(0,f.jsx)(`div`,{className:`text-[9px] font-black uppercase text-center border-b border-black pb-0.5 mb-1 tracking-wider`,children:E}),O&&(0,f.jsx)(`div`,{className:`text-[12px] font-black leading-tight uppercase mb-1`,children:e.name}),(0,f.jsxs)(`div`,{className:`flex items-start justify-between gap-2 my-1`,children:[(0,f.jsxs)(`div`,{className:`text-[9px] font-mono leading-tight flex-1`,children:[R&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`SEDE:`}),` `,G]}),A&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`SKU:`}),` `,e.sku]}),M&&t&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`LOTE:`}),` `,t.code]}),P&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`ELAB:`}),` `,W]}),I&&(0,f.jsxs)(`div`,{className:`font-bold text-black`,children:[(0,f.jsx)(`strong`,{children:`VENCE:`}),` `,t?.expiresAt?new Date(t.expiresAt).toLocaleDateString():`30 DÍAS`]}),B&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`COSTO:`}),` S/ `,e.costPerUnit.toFixed(2)]})]}),(S===`qr`||S===`both`)&&H&&(0,f.jsx)(`div`,{className:`w-14 h-14 flex-shrink-0`,children:(0,f.jsx)(`img`,{src:H,alt:`QR Preview`,className:`w-full h-full object-contain`})})]}),(S===`code128`||S===`both`)&&K&&(0,f.jsx)(`div`,{className:`w-full flex justify-center mt-1`,children:(0,f.jsx)(`img`,{src:K,alt:`Barcode Preview`,className:`max-w-full h-auto`})})]}),(0,f.jsx)(`p`,{className:`text-[11px] text-zinc-400 mt-4 text-center max-w-xs`,children:`Optimizado para impresoras térmicas adhesivas directas (Zebra, Xprinter, TSC, Bixolon, etc.)`})]})]}),(0,f.jsxs)(`div`,{className:`p-6 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 flex items-center justify-end gap-3`,children:[(0,f.jsx)(`button`,{type:`button`,onClick:l,className:`px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 transition-colors`,children:`Cerrar`}),(0,f.jsxs)(`button`,{type:`button`,onClick:async()=>{await d({preset:g,widthMm:v,heightMm:b,symbology:S,fields:{showItemName:O,showSkuBarcode:A,showLotCode:M,showExpiryDate:I,showProductionDate:P,showBranchName:R,showPriceOrCost:B,showResponsible:!1},customHeader:E,copies:w},{item:e,lot:t,branchName:G,responsibleName:`Operador ERP`},w)},className:`px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm shadow-lg shadow-amber-600/20 flex items-center gap-2 whitespace-nowrap shrink-0 transition-all`,children:[(0,f.jsx)(r,{className:`w-4 h-4`}),`Imprimir `,w,` `,w===1?`Etiqueta`:`Etiquetas`]})]})]})}):null};export{m as t};