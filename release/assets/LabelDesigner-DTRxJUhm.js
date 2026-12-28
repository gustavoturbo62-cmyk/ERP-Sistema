import{r as e}from"./rolldown-runtime-XKyaHtl9.js";import{s as t}from"./vendor-emoji-CB7AoU7c.js";import{f as n,m as r,p as i}from"./index-DzdRRUFi.js";import{r as a}from"./SettingsContext-BuMN2TVO.js";import{Ot as o,Y as s,r as c}from"./vendor-icons--3kCTZG2.js";import{p as l}from"./vendor-flow-3zLyhWc_.js";var u=e(t(),1);async function d(e,t,n=e.copies||1){var a,o,s,c,l,u;let d=t.lot?JSON.stringify({type:`lot`,code:t.lot.code,item:t.item.sku,exp:t.lot.expiresAt}):JSON.stringify({type:`item`,sku:t.item.sku,bar:t.item.barcode}),f=``;(e.symbology===`qr`||e.symbology===`both`)&&(f=await r(d,120));let p=t.lot?t.lot.code:t.item.barcode||t.item.sku,m=e.symbology===`code128`||e.symbology===`both`?i(p,{height:e.heightMm<=25?24:32,displayValue:!0}):``,h=document.createElement(`iframe`);h.style.position=`fixed`,h.style.right=`0`,h.style.bottom=`0`,h.style.width=`0`,h.style.height=`0`,h.style.border=`0`,document.body.appendChild(h);let g=(a=h.contentWindow)==null?void 0:a.document;if(!g)throw document.body.removeChild(h),Error(`No se pudo inicializar el driver de impresión de etiquetas.`);let _=e=>{if(!e)return`--`;let t=new Date(e);return`${String(t.getDate()).padStart(2,`0`)}/${String(t.getMonth()+1).padStart(2,`0`)}/${t.getFullYear()}`},v=(o=t.lot)!=null&&o.expiresAt?_(t.lot.expiresAt):void 0,y=(s=t.lot)!=null&&s.producedAt?_(t.lot.producedAt):_(new Date().toISOString()),b=((c=t.lot)==null?void 0:c.storageLocation)||t.item.storageLocation,x=(l=t.lot)!=null&&l.status?{en_espera:`EN ESPERA`,liberado:`LIBERADO`,en_evaluacion:`EN EVALUACIÓN`}[t.lot.status]||t.lot.status.toUpperCase():void 0,S=((u=t.lot)==null?void 0:u.responsibleName)||t.responsibleName,C=``;for(let r=0;r<n;r++){var w;C+=`
      <div class="label-page">
        ${e.customHeader?`<div class="label-header">${e.customHeader}</div>`:``}

        <div class="label-title">${t.item.name}</div>

        <div class="label-body">
          <div class="label-details">
            ${e.fields.showBranchName&&t.branchName?`<div class="meta-row"><strong>SEDE:</strong> ${t.branchName}</div>`:``}
            ${e.fields.showSkuBarcode?`<div class="meta-row"><strong>SKU:</strong> ${t.item.sku}</div>`:``}
            ${e.fields.showLotCode&&t.lot?`<div class="meta-row"><strong>LOTE:</strong> ${t.lot.code}</div>`:``}
            ${e.fields.showStorageLocation&&b?`<div class="meta-row"><strong>UBIC:</strong> ${b}</div>`:``}
            ${e.fields.showReleaseStatus&&x?`<div class="meta-row"><strong>EST:</strong> ${x}</div>`:``}
            ${e.fields.showProductionDate?`<div class="meta-row"><strong>ELAB:</strong> ${y}</div>`:``}
            ${e.fields.showExpiryDate&&v?`<div class="meta-row meta-alert"><strong>VENCE:</strong> ${v}</div>`:``}
            ${e.fields.showPriceOrCost?`<div class="meta-row"><strong>COSTO U:</strong> S/ ${(((w=t.lot)==null?void 0:w.unitCost)||t.item.costPerUnit||0).toFixed(2)}</div>`:``}
            ${e.fields.showResponsible&&S?`<div class="meta-row"><strong>RESP:</strong> ${S}</div>`:``}
          </div>

          ${f?`
            <div class="label-qr">
              <img src="${f}" alt="QR" />
            </div>
          `:``}
        </div>

        ${e.fields.showPepsPriority&&t.isPepsPriority?`<div class="peps-ribbon">USAR PRIMERO · PEPS</div>`:``}

        ${m?`
          <div class="label-barcode">
            ${m}
          </div>
        `:``}
      </div>
    `}let T=`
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
          .peps-ribbon {
            background: #facc15;
            color: #000;
            font-size: 6pt;
            font-weight: 900;
            text-align: center;
            letter-spacing: 0.4px;
            padding: 0.5mm 1mm;
            margin: 0.5mm 0;
            border: 0.5px solid #000;
            text-transform: uppercase;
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
        ${C}
      </body>
    </html>
  `;g.open(),g.write(T),g.close(),setTimeout(()=>{var e,t;(e=h.contentWindow)==null||e.focus(),(t=h.contentWindow)==null||t.print(),setTimeout(()=>{document.body.contains(h)&&document.body.removeChild(h)},1500)},350)}var f=l(),p={"50x30":{w:50,h:30,label:`50 × 30 mm (Estándar Adhesivo Cocina)`},"40x25":{w:40,h:25,label:`40 × 25 mm (Frasco / Caja Compacta)`},"58x40":{w:58,h:40,label:`58 × 40 mm (Amplia / Lote con QR)`},custom:{w:50,h:30,label:`Personalizado (mm)`}},m=({item:e,lot:t,isOpen:i,onClose:l,isPepsPriority:m=!1})=>{var h;let{tenants:g,activeTenant:_}=a(),[v,y]=(0,u.useState)(`50x30`),[b,x]=(0,u.useState)(50),[S,C]=(0,u.useState)(30),[w,T]=(0,u.useState)(`both`),[E,ee]=(0,u.useState)(1),[D,O]=(0,u.useState)(`GASTRO RESTAURANTE`),[k,A]=(0,u.useState)(!0),[j,M]=(0,u.useState)(!0),[N,te]=(0,u.useState)(!!t),[P,F]=(0,u.useState)(!0),[I,L]=(0,u.useState)(!0),[R,z]=(0,u.useState)(!0),[B,ne]=(0,u.useState)(!1),[V,H]=(0,u.useState)(!!(t!=null&&t.responsibleName)),[U,W]=(0,u.useState)(!!(t!=null&&t.storageLocation||e.storageLocation)),[G,K]=(0,u.useState)(!!(t!=null&&t.status)),[q,J]=(0,u.useState)(m),Y=(t==null?void 0:t.storageLocation)||e.storageLocation,X=t!=null&&t.status?{en_espera:`EN ESPERA`,liberado:`LIBERADO`,en_evaluacion:`EN EVALUACIÓN`}[t.status]||t.status.toUpperCase():void 0,[Z,re]=(0,u.useState)(``),[ie]=(0,u.useState)(()=>new Date().toLocaleDateString()),Q=((h=g.find(e=>e.id===(_==null?void 0:_.id)))==null?void 0:h.name)||(_==null?void 0:_.name)||`Sede Principal`,$=(0,u.useMemo)(()=>{let r=t?t.code:e.barcode||e.sku;return n(r,{height:S<=25?24:32})},[e,t,S]),ae=e=>{y(e),e!==`custom`&&(x(p[e].w),C(p[e].h))};return(0,u.useEffect)(()=>{let n=!1,i=JSON.stringify(t?{t:`lot`,c:t.code,sku:e.sku,exp:t.expiresAt}:{t:`item`,sku:e.sku,b:e.barcode});return r(i,120).then(e=>{n||re(e)}),()=>{n=!0}},[e,t]),i?(0,f.jsx)(`div`,{className:`fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4`,children:(0,f.jsxs)(`div`,{className:`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl`,children:[(0,f.jsxs)(`div`,{className:`p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between`,children:[(0,f.jsxs)(`div`,{className:`flex items-center gap-3`,children:[(0,f.jsx)(`div`,{className:`p-2.5 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400`,children:(0,f.jsx)(o,{className:`w-6 h-6`})}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`h2`,{className:`text-xl font-black text-zinc-900 dark:text-white`,children:`Impresión de Etiquetas Adhesivas`}),(0,f.jsxs)(`p`,{className:`text-xs text-zinc-500 dark:text-zinc-400`,children:[e.name,` • SKU: `,(0,f.jsx)(`span`,{className:`font-mono font-semibold`,children:e.sku}),t&&(0,f.jsxs)(f.Fragment,{children:[` • Lote: `,(0,f.jsx)(`span`,{className:`font-mono font-semibold text-amber-500`,children:t.code})]})]})]})]}),(0,f.jsx)(`button`,{onClick:l,className:`p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors`,children:(0,f.jsx)(c,{className:`w-5 h-5`})})]}),(0,f.jsxs)(`div`,{className:`flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-8`,children:[(0,f.jsxs)(`div`,{className:`space-y-6`,children:[(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`Tamaño de Etiqueta (Preset)`}),(0,f.jsx)(`select`,{value:v,onChange:e=>ae(e.target.value),className:`w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20`,children:Object.entries(p).map(([e,t])=>(0,f.jsx)(`option`,{value:e,children:t.label},e))}),v===`custom`&&(0,f.jsxs)(`div`,{className:`grid grid-cols-2 gap-3 mt-3`,children:[(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-[11px] text-zinc-500 block mb-1`,children:`Ancho (mm)`}),(0,f.jsx)(`input`,{type:`number`,value:b,onChange:e=>x(Number(e.target.value)),className:`w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm`})]}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-[11px] text-zinc-500 block mb-1`,children:`Alto (mm)`}),(0,f.jsx)(`input`,{type:`number`,value:S,onChange:e=>C(Number(e.target.value)),className:`w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm`})]})]})]}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`Código Gráfico (Simbología)`}),(0,f.jsx)(`div`,{className:`grid grid-cols-3 gap-2`,children:[{id:`both`,label:`Ambos (Barra + QR)`},{id:`code128`,label:`Solo Code128`},{id:`qr`,label:`Solo QR`}].map(e=>(0,f.jsx)(`button`,{type:`button`,onClick:()=>T(e.id),className:`py-2 px-2 text-xs font-semibold rounded-xl border transition-all ${w===e.id?`border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400`:`border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800`}`,children:e.label},e.id))})]}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`Campos Visibles en Etiqueta`}),(0,f.jsx)(`div`,{className:`grid grid-cols-2 gap-2 text-xs`,children:[{label:`Nombre Insumo`,checked:k,set:A},{label:`SKU / Código`,checked:j,set:M},{label:`Lote de Producción`,checked:N,set:te},{label:`Fecha Elaboración`,checked:P,set:F},{label:`Fecha Vencimiento`,checked:I,set:L},{label:`Nombre Sucursal`,checked:R,set:z},{label:`Costo Unitario`,checked:B,set:ne},{label:`Ubicación Almacén`,checked:U,set:W},{label:`Responsable`,checked:V,set:H},{label:`Estado Lote`,checked:G,set:K},{label:`Cinta PEPS "Usar primero"`,checked:q,set:J}].map((e,t)=>(0,f.jsxs)(`label`,{className:`flex items-center gap-2 p-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-100 dark:border-zinc-800/60 cursor-pointer`,children:[(0,f.jsx)(`input`,{type:`checkbox`,checked:e.checked,onChange:t=>e.set(t.target.checked),className:`rounded text-amber-600 focus:ring-amber-500/20`}),(0,f.jsx)(`span`,{className:`text-zinc-700 dark:text-zinc-300`,children:e.label})]},t))})]}),(0,f.jsxs)(`div`,{className:`grid grid-cols-2 gap-3`,children:[(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`N° de Copias`}),(0,f.jsx)(`input`,{type:`number`,min:1,max:500,value:E,onChange:e=>ee(Math.max(1,Number(e.target.value))),className:`w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-semibold`})]}),(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`label`,{className:`text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider block mb-2`,children:`Encabezado`}),(0,f.jsx)(`input`,{type:`text`,value:D,onChange:e=>O(e.target.value),className:`w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm`})]})]})]}),(0,f.jsxs)(`div`,{className:`flex flex-col items-center justify-center p-6 bg-zinc-100 dark:bg-zinc-950/60 rounded-2xl border border-zinc-200 dark:border-zinc-800`,children:[(0,f.jsxs)(`span`,{className:`text-xs font-bold uppercase tracking-wider text-zinc-400 mb-4 flex items-center gap-1.5`,children:[(0,f.jsx)(s,{className:`w-3.5 h-3.5`}),`Vista Previa en Escala (`,b,` × `,S,` mm)`]}),(0,f.jsxs)(`div`,{style:{width:`${b*5.5}px`,minHeight:`${S*5.5}px`},className:`bg-white text-black p-3.5 rounded-lg shadow-xl border border-zinc-300 flex flex-col justify-between font-sans select-none overflow-hidden`,children:[D&&(0,f.jsx)(`div`,{className:`text-[9px] font-black uppercase text-center border-b border-black pb-0.5 mb-1 tracking-wider`,children:D}),k&&(0,f.jsx)(`div`,{className:`text-[12px] font-black leading-tight uppercase mb-1`,children:e.name}),(0,f.jsxs)(`div`,{className:`flex items-start justify-between gap-2 my-1`,children:[(0,f.jsxs)(`div`,{className:`text-[9px] font-mono leading-tight flex-1`,children:[R&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`SEDE:`}),` `,Q]}),j&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`SKU:`}),` `,e.sku]}),N&&t&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`LOTE:`}),` `,t.code]}),U&&Y&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`UBIC:`}),` `,Y]}),G&&X&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`EST:`}),` `,X]}),P&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`ELAB:`}),` `,ie]}),I&&(0,f.jsxs)(`div`,{className:`font-bold text-black`,children:[(0,f.jsx)(`strong`,{children:`VENCE:`}),` `,t!=null&&t.expiresAt?new Date(t.expiresAt).toLocaleDateString():`30 DÍAS`]}),B&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`COSTO:`}),` S/ `,e.costPerUnit.toFixed(2)]}),V&&(0,f.jsxs)(`div`,{children:[(0,f.jsx)(`strong`,{children:`RESP:`}),` `,(t==null?void 0:t.responsibleName)||`Operador ERP`]})]}),(w===`qr`||w===`both`)&&Z&&(0,f.jsx)(`div`,{className:`w-14 h-14 flex-shrink-0`,children:(0,f.jsx)(`img`,{src:Z,alt:`QR Preview`,className:`w-full h-full object-contain`})})]}),q&&(0,f.jsx)(`div`,{className:`w-full bg-yellow-400 text-black text-[9px] font-black text-center uppercase tracking-wider py-0.5 my-1 border border-black`,children:`USAR PRIMERO · PEPS`}),(w===`code128`||w===`both`)&&$&&(0,f.jsx)(`div`,{className:`w-full flex justify-center mt-1`,children:(0,f.jsx)(`img`,{src:$,alt:`Barcode Preview`,className:`max-w-full h-auto`})})]}),(0,f.jsx)(`p`,{className:`text-[11px] text-zinc-400 mt-4 text-center max-w-xs`,children:`Optimizado para impresoras térmicas adhesivas directas (Zebra, Xprinter, TSC, Bixolon, etc.)`})]})]}),(0,f.jsxs)(`div`,{className:`p-6 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 flex items-center justify-end gap-3`,children:[(0,f.jsx)(`button`,{type:`button`,onClick:l,className:`px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 transition-colors`,children:`Cerrar`}),(0,f.jsxs)(`button`,{type:`button`,onClick:async()=>{await d({preset:v,widthMm:b,heightMm:S,symbology:w,fields:{showItemName:k,showSkuBarcode:j,showLotCode:N,showExpiryDate:I,showProductionDate:P,showBranchName:R,showPriceOrCost:B,showResponsible:V,showStorageLocation:U,showReleaseStatus:G,showPepsPriority:q},customHeader:D,copies:E},{item:e,lot:t,branchName:Q,responsibleName:(t==null?void 0:t.responsibleName)||`Operador ERP`,isPepsPriority:q},E)},className:`px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm shadow-lg shadow-amber-600/20 flex items-center gap-2 whitespace-nowrap shrink-0 transition-all`,children:[(0,f.jsx)(o,{className:`w-4 h-4`}),`Imprimir `,E,` `,E===1?`Etiqueta`:`Etiquetas`]})]})]})}):null};export{m as t};