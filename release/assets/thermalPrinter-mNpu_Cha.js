import{t as e}from"./orderItemSummary-DPaHVibZ.js";var t={schemaVersion:2,paperWidth:`80mm`,density:`normal`,fontFamily:`sans-serif`,receipt:{showLogo:!0,businessName:``,slogan:``,ruc:``,address:``,phone:``,showOrderNumber:!0,showChannel:!0,showWaiter:!0,showCustomer:!0,showDateTime:!0,showItemSizes:!0,showItemModifiers:!0,showItemNotes:!0,showUnitPrice:!0,showSubtotal:!0,showIgvBreakdown:!0,showDiscount:!0,showDeliveryFee:!0,showTipSuggestion:!1,tipPercentage:10,showQrCode:!0,qrType:`yape_plin`,footerMessage:`¡Gracias por su preferencia!`,wifiInfo:``},comanda:{headerStation:`COCINA & HORNO`,showBigOrderNumber:!0,showTableHighlight:!0,showChannelBadge:!0,showOrderTime:!0,showItemModifiers:!0,highlightItemNotes:!0,showServerName:!0,footerNote:`--- FIN DE COMANDA / CONTROL INTERNO ---`}},n=`kh_thermal_print_config`,r={businessName:[`GASTRO RESTAURANTE`,`GASTROERP`],slogan:[`El verdadero sabor al horno de piedra`],ruc:[`RUC 20608945123`,`20608945123`],address:[`Av. Primavera 1024, Santiago de Surco - Lima`],phone:[`Central: (01) 748-9000 · WhatsApp: 998-289-752`],wifiInfo:[`WiFi Clientes: Gastro_Guest (Clave: pizza2026)`]};function i(e,t){let n=String(e||``).trim();return!n||t.some(e=>e.toLowerCase()===n.toLowerCase())}function a(e){var t,n;let r=e.companyInfo||{},i=e.customization||{},a=Array.isArray(e.tenants)?e.tenants:[],o=e.orderTenantId||e.activeTenantId||((t=a[0])==null?void 0:t.id),s=a.find(e=>(e==null?void 0:e.id)===o)||a[0]||{},c=(s==null?void 0:s.operations)||{},l=Array.isArray(r.wallets)?r.wallets:[],u=l.find(e=>e&&(!e.branchId||e.branchId===o))||l[0],d=String(r.commercialName||i.appName||r.legalName||``).trim(),f=String(r.legalName||``).trim(),p=String(i.logoLight||i.storeHeaderLogo||i.logoDark||i.favicon||``).trim(),m=String(r.taxId||r.ruc||``).trim(),h=m?m.toUpperCase().startsWith(`RUC`)?m:`RUC ${m}`:``,g=String(s.name||``).trim(),_=String(c.address||r.address||r.fiscalAddress||``).trim(),v=[c.phone?`Tel: ${String(c.phone).trim()}`:``,r.phone&&String(r.phone).trim()!==String(c.phone||``).trim()?`Central: ${String(r.phone).trim()}`:``].filter(Boolean).join(` · `),y=String(((n=i.seo)==null?void 0:n.canonicalUrl)||``).trim();return{brandName:d,legalName:f,logoUrl:p,ruc:h,branchName:g,address:_,phone:v,website:String(r.website||(y&&!/gastroerp\.com/i.test(y)?y:``)).trim(),wallet:u?{provider:String(u.provider||`Yape / Plin`),phone:String(u.phone||``),holderName:String(u.holderName||``),qrImageUrl:u.qrImageUrl?String(u.qrImageUrl):void 0}:void 0}}function o(e){let t={brandName:``,legalName:``,logoUrl:``,ruc:``,branchName:``,address:``,phone:``,website:``};if(typeof window>`u`)return t;try{let n=localStorage.getItem(`gastro_erp_settings_v3`);if(!n)return t;let r=JSON.parse(n);return a({companyInfo:r==null?void 0:r.companyInfo,customization:r==null?void 0:r.customization,tenants:r==null?void 0:r.tenants,activeTenantId:r==null?void 0:r.activeTenantId,orderTenantId:e})}catch{return t}}function s(e){return String(e||``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function c(){try{let e=localStorage.getItem(n);if(e){let n=JSON.parse(e),a={...t,...n,receipt:{...t.receipt,...n.receipt||{}},comanda:{...t.comanda,...n.comanda||{}}};return(!n.schemaVersion||Number(n.schemaVersion)<2)&&(a.schemaVersion=2,a.fontFamily=`sans-serif`,i(a.receipt.businessName,r.businessName)&&(a.receipt.businessName=``),i(a.receipt.slogan,r.slogan)&&(a.receipt.slogan=``),i(a.receipt.ruc,r.ruc)&&(a.receipt.ruc=``),i(a.receipt.address,r.address)&&(a.receipt.address=``),i(a.receipt.phone,r.phone)&&(a.receipt.phone=``),i(a.receipt.wifiInfo,r.wifiInfo)&&(a.receipt.wifiInfo=``),l(a)),a}}catch(e){console.error(`Error reading thermal print config`,e)}return t}function l(e){try{localStorage.setItem(n,JSON.stringify(e))}catch(e){console.error(`Error saving thermal print config`,e)}}function u(e){return(e||``).replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F100}-\u{1F1FF}\u{1F200}-\u{1F2FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2300}-\u{23FF}\u{2B50}\u{203C}\u{2049}\u{2194}-\u{2199}\u{21A9}-\u{21AA}\u{2934}-\u{2935}\u{25AA}-\u{25AB}\u{25B6}\u{25C0}\u{25FB}-\u{25FE}]/gu,``).trim()}function d(e){let t=String(e||``).split(/\s*·\s*/).map(e=>e.trim()).filter(Boolean),n=[],r=``;for(let e of t)/^GPS:\s*https?:\/\//i.test(e)?r=e:n.includes(e)||n.push(e);return r&&n.push(r),n.join(` · `)}function f(t,n,a,l){var f;let p=a||c(),m=l||o(n.tenantId),h=p.paperWidth===`58mm`?`54mm`:`76mm`,g=p.density===`compact`?`11px`:p.density===`expanded`?`13.5px`:`12px`,_=p.fontFamily===`monospace`?`'JetBrains Mono', 'Cascadia Mono', 'Consolas', 'Courier New', monospace`:`'Inter', 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif`,v=n.orderNumber||`#000`,y=n.createdAt?new Date(n.createdAt).toLocaleString(`es-PE`,{day:`2-digit`,month:`2-digit`,year:`numeric`,hour:`2-digit`,minute:`2-digit`}):new Date().toLocaleString(`es-PE`,{day:`2-digit`,month:`2-digit`,year:`numeric`,hour:`2-digit`,minute:`2-digit`}),b=n.channel===`pos-salon`?`SALÓN${n.tableNumber?` · MESA ${n.tableNumber}`:``}`:n.channel===`pos-takeaway`?`PARA LLEVAR`:n.channel===`pos-delivery`?`DELIVERY POS`:n.channel===`online`?`TIENDA WEB`:`VENTA DIRECTA`,x=``;if(t===`receipt`){let t=p.receipt,a=!i(t.businessName,r.businessName)&&t.businessName.trim()||m.brandName||`MI RESTAURANTE`,o=i(t.slogan,r.slogan)?``:t.slogan.trim(),c=!i(t.ruc,r.ruc)&&t.ruc.trim()||m.ruc,l=!i(t.address,r.address)&&t.address.trim()||m.address,f=!i(t.phone,r.phone)&&t.phone.trim()||m.phone,h=i(t.wifiInfo,r.wifiInfo)?``:t.wifiInfo.trim(),g=n.paymentMethod?{yape:`Yape`,plin:`Plin`,tarjeta:`Tarjeta`,culqi:`Tarjeta / Culqi`,mercadopago:`Mercado Pago`,flow:`Flow Perú`,culqi_card:`Tarjeta Culqi`,culqi_yape:`Yape Culqi`,efectivo:`Efectivo`,transferencia:`Transferencia`,mixto:`Mixto`}[n.paymentMethod]||String(n.paymentMethod).replace(/_/g,` `):``,_=n.paymentStatus===`pagado`?`Pagado`:n.paymentStatus===`pendiente`?`Pendiente`:n.paymentStatus===`reembolsado`?`Reembolsado`:``,S=n.subtotal??Math.max(0,n.total-(n.deliveryFee||0)),C=n.total/1.18,w=n.total-C,T=n.total*((t.tipPercentage||10)/100);x=`
      <div style="text-align: center; margin-bottom: 10px;">
        ${t.showLogo&&m.logoUrl?`<div style="margin-bottom: 5px;"><img src="${s(m.logoUrl)}" alt="${s(a)}" style="max-height: 44px; max-width: 140px; object-fit: contain; filter: grayscale(100%) contrast(1.25); display: inline-block;" /></div>`:``}
        <div style="font-size: 17px; font-weight: 900; letter-spacing: -0.02em; text-transform: uppercase; line-height: 1.15;">
          ${s(u(a))}
        </div>
        ${m.legalName&&m.legalName.toLowerCase()!==a.toLowerCase()?`<div style="font-size: 9.5px; font-weight: 600; color: #333; margin-top: 1px;">${s(u(m.legalName))}</div>`:``}
        ${o?`<div style="font-size: 10px; font-style: italic; color: #444; margin-top: 2px;">${s(u(o))}</div>`:``}
        ${c?`<div style="font-size: 10.5px; font-weight: 700; margin-top: 3px; font-variant-numeric: tabular-nums;">${s(u(c))}</div>`:``}
        ${m.branchName?`<div style="font-size: 10px; font-weight: 700; margin-top: 2px;">Sede: ${s(u(m.branchName))}</div>`:``}
        ${l?`<div style="font-size: 9.5px; color: #222; margin-top: 1px;">${s(u(l))}</div>`:``}
        ${f?`<div style="font-size: 9.5px; color: #222; margin-top: 1px; font-variant-numeric: tabular-nums;">${s(u(f))}</div>`:``}
      </div>

      <div style="border: 1.5px solid #111; border-radius: 8px; padding: 7px 9px; margin-bottom: 10px; font-size: 10.5px;">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 4px; padding-bottom: 4px; border-bottom: 1px dashed #999;">
          ${t.showOrderNumber?`<span style="font-size: 13px; font-weight: 900; letter-spacing: -0.02em; font-variant-numeric: tabular-nums;">${s(v)}</span>`:`<span></span>`}
          ${t.showChannel?`<span style="background: #111; color: #fff; font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 999px; letter-spacing: 0.04em;">${s(b)}</span>`:``}
        </div>
        ${t.showDateTime?`<div style="display: flex; justify-content: space-between; gap: 6px; margin-top: 2px;"><span style="color: #444; font-weight: 600;">Fecha</span><span style="font-weight: 700; font-variant-numeric: tabular-nums;">${s(y)}</span></div>`:``}
        ${t.showCustomer&&n.customerName?`<div style="display: flex; justify-content: space-between; gap: 6px; margin-top: 2px;"><span style="color: #444; font-weight: 600;">Cliente</span><span style="font-weight: 700; text-align: right;">${s(n.customerName)}${n.customerDni?` · ${s(n.customerDni)}`:``}</span></div>`:``}
        ${t.showCustomer&&n.customerPhone?`<div style="display: flex; justify-content: space-between; gap: 6px; margin-top: 2px;"><span style="color: #444; font-weight: 600;">Teléfono</span><span style="font-weight: 700; font-variant-numeric: tabular-nums;">${s(n.customerPhone)}</span></div>`:``}
        ${g?`<div style="display: flex; justify-content: space-between; gap: 6px; margin-top: 2px;"><span style="color: #444; font-weight: 600;">Pago</span><span style="font-weight: 700; text-align: right;">${s(g)}${_?` · ${s(_)}`:``}</span></div>`:``}
        ${n.flowReference||n.mercadoPagoReference||n.culqiReference?`<div style="margin-top: 2px; font-size: 9.5px; color: #333;"><span style="color: #444; font-weight: 600;">Ref. pago:</span> ${s(n.flowReference||n.mercadoPagoReference||n.culqiReference||``)}</div>`:``}
        ${n.deliveryAddress?`<div style="margin-top: 3px; font-size: 10px;"><span style="color: #444; font-weight: 600;">Dirección:</span> <span style="font-weight: 600;">${s(n.deliveryAddress)}</span></div>`:``}
        ${n.deliveryReference?`<div style="margin-top: 1px; font-size: 9.5px; color: #333;"><span style="color: #444; font-weight: 600;">Ref.:</span> ${s(d(n.deliveryReference))}</div>`:``}
      </div>

      <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 11px;">
        <thead>
          <tr style="border-bottom: 1.5px solid #111; text-align: left;">
            <th style="padding-bottom: 4px; font-size: 9.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase;">Detalle</th>
            <th style="text-align: right; padding-bottom: 4px; font-size: 9.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase;">Importe</th>
          </tr>
        </thead>
        <tbody>
          ${(n.items||[]).map(n=>{let r=Math.max(1,Number(n.quantity)||1),i=Number(n.totalPrice||n.unitPrice*r),a=t.showItemModifiers?e(n):null,o=a?a.additionalItems.reduce((e,t)=>e+Number(t.price||0)*r,0):0,c=o>0&&i>=o,l=c?Number((i-o).toFixed(2)):i,d=a&&a.hasDetails?(()=>{let e=[];return a.groupedSelections.forEach(t=>{let n=t.items.map(e=>`${s(u(e.label))}${!c&&e.priceDelta>0?` (+S/ ${e.priceDelta.toFixed(2)})`:``}`).join(` · `);e.push(`<div style="font-size: 9.5px; color: #222; padding-left: 8px; margin-top: 1px;"><strong>${s(u(t.groupName))}:</strong> ${n}</div>`)}),a.includedItems.length>0&&e.push(`<div style="font-size: 9.5px; color: #222; padding-left: 8px; margin-top: 1px;"><strong>Incluye:</strong> ${a.includedItems.map(e=>s(u(e.label))).join(` + `)}</div>`),a.additionalItems.length>0&&(e.push(`<div style="font-size: 9px; font-weight: 800; color: #111; padding-left: 8px; margin-top: 2px;">+ Adicionales:</div>`),a.additionalItems.forEach(t=>{let n=t.quantity>1?`${t.quantity}x `:``,i=Number(t.price||0)*r;if(c&&i>0)e.push(`<div style="display: flex; justify-content: space-between; gap: 6px; font-size: 9.5px; color: #222; padding-left: 12px;"><span>· ${n}${s(u(t.label))}</span><span style="font-weight: 700; white-space: nowrap;">S/ ${i.toFixed(2)}</span></div>`);else{let r=i>0?` (+S/ ${i.toFixed(2)})`:``;e.push(`<div style="font-size: 9.5px; color: #222; padding-left: 12px;">· ${n}${s(u(t.label))}${r}</div>`)}})),e.join(``)})():``;return`
            <tr style="border-bottom: 1px dashed #ccc;">
              <td colspan="2" style="padding: 5px 0; vertical-align: top;">
                <div style="display: flex; justify-content: space-between; gap: 6px; align-items: flex-start;">
                  <div style="font-weight: 700; line-height: 1.25;">
                    <span style="display: inline-block; font-weight: 900; margin-right: 3px; font-variant-numeric: tabular-nums;">${r}x</span>${s(n.productName)}
                    ${t.showItemSizes&&n.size?`<span style="font-size: 10px; font-weight: 600; color: #333;"> (${s(n.size.name)})</span>`:``}
                  </div>
                  <span style="white-space: nowrap; font-weight: 800; font-variant-numeric: tabular-nums;">S/ ${l.toFixed(2)}</span>
                </div>
                ${n.halfAndHalf?`<div style="font-size: 9.5px; color: #333; padding-left: 8px; margin-top: 1px;">½ ${s(n.halfAndHalf.firstHalfName)} + ½ ${s(n.halfAndHalf.secondHalfName)}</div>`:``}
                ${d}
                ${t.showItemNotes&&n.notes?`<div style="font-size: 9.5px; font-style: italic; color: #333; padding-left: 8px; margin-top: 2px;">Nota: ${s(n.notes)}</div>`:``}
              </td>
            </tr>
          `}).join(``)}
        </tbody>
      </table>

      <div style="padding-top: 2px; margin-bottom: 10px; font-size: 10.5px; font-variant-numeric: tabular-nums;">
        ${t.showSubtotal?`<div style="display: flex; justify-content: space-between; margin-bottom: 2px;"><span style="color: #444;">Subtotal</span><span style="font-weight: 700;">S/ ${S.toFixed(2)}</span></div>`:``}
        ${t.showDeliveryFee&&n.deliveryFee&&n.deliveryFee>0?`<div style="display: flex; justify-content: space-between; margin-bottom: 2px;"><span style="color: #444;">Delivery</span><span style="font-weight: 700;">S/ ${n.deliveryFee.toFixed(2)}</span></div>`:``}
        ${t.showDiscount&&n.discount&&n.discount>0?`<div style="display: flex; justify-content: space-between; margin-bottom: 2px;"><span style="color: #444;">Descuento</span><span style="font-weight: 700;">- S/ ${n.discount.toFixed(2)}</span></div>`:``}
        ${t.showIgvBreakdown?`<div style="display: flex; justify-content: space-between; margin-bottom: 2px; font-size: 9.5px; color: #444;"><span>Op. Gravada</span><span>S/ ${C.toFixed(2)}</span></div><div style="display: flex; justify-content: space-between; margin-bottom: 2px; font-size: 9.5px; color: #444;"><span>IGV (18%)</span><span>S/ ${w.toFixed(2)}</span></div>`:``}
        <div style="display: flex; justify-content: space-between; align-items: center; background: #111; color: #fff; border-radius: 6px; padding: 6px 9px; margin-top: 5px; font-size: 13.5px; font-weight: 900;">
          <span>TOTAL A PAGAR</span>
          <span>S/ ${n.total.toFixed(2)}</span>
        </div>
        ${t.showTipSuggestion?`<div style="display: flex; justify-content: space-between; font-size: 9.5px; font-style: italic; color: #444; margin-top: 4px;"><span>Propina sugerida (${t.tipPercentage}%)</span><span>S/ ${T.toFixed(2)}</span></div>`:``}
      </div>

      <div style="text-align: center; border-top: 1px dashed #888; padding-top: 7px; font-size: 9.5px;">
        ${h?`<div style="margin-bottom: 3px; color: #333;">${s(h)}</div>`:``}
        ${t.footerMessage?`<div style="font-weight: 700; margin-bottom: 5px; color: #111;">${s(t.footerMessage)}</div>`:``}
        ${t.showQrCode&&m.wallet?`<div style="margin-top: 4px; display: inline-block; padding: 6px 10px; border: 1.5px solid #111; border-radius: 8px;">
                ${m.wallet.qrImageUrl?`<img src="${s(m.wallet.qrImageUrl)}" alt="QR ${s(m.wallet.provider)}" style="width: 82px; height: 82px; object-fit: contain; display: block; margin: 0 auto 4px;" />`:``}
                <div style="font-size: 9px; font-weight: 900; text-transform: uppercase;">${s(m.wallet.provider)}: ${s(m.wallet.phone)}</div>
                ${m.wallet.holderName?`<div style="font-size: 8.5px; color: #333;">${s(m.wallet.holderName)}</div>`:``}
               </div>`:``}
        ${m.website?`<div style="margin-top: 5px; font-size: 8.5px; color: #555;">${s(m.website)}</div>`:``}
      </div>
    `}else{let t=p.comanda;x=`
      <div style="text-align: center; border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 6px;">
        <div style="font-size: 16px; font-weight: 900; letter-spacing: 1px;">*** COMANDA DE ${t.headerStation} ***</div>
        ${t.showBigOrderNumber?`<div style="font-size: 24px; font-weight: 900; margin: 2px 0;">${v}</div>`:``}
        ${t.showTableHighlight&&n.tableNumber?`<div style="display: inline-block; font-size: 18px; font-weight: 900; padding: 2px 8px; border: 2px solid #000; margin-top: 2px;">MESA: ${n.tableNumber}</div>`:``}
      </div>

      <div style="border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 6px; font-size: 11px;">
        ${t.showOrderTime?`<div><strong>HORA:</strong> ${y}</div>`:``}
        ${t.showChannelBadge?`<div><strong>CANAL:</strong> ${b}</div>`:``}
        ${n.customerName?`<div><strong>CLIENTE:</strong> ${n.customerName}</div>`:``}
      </div>

      <div style="margin-bottom: 8px;">
        ${(n.items||[]).map(n=>`
          <div style="border-bottom: 1px dashed #666; padding: 4px 0;">
            <div style="font-size: 14px; font-weight: 900;">
              ${n.quantity} x ${n.productName}
              ${n.size?`<span style="font-size: 12px; font-weight: bold;"> (${n.size.name})</span>`:``}
            </div>
            ${n.halfAndHalf?`<div style="font-size: 12px; font-weight: bold; padding-left: 8px;">[1/2] ${u(n.halfAndHalf.firstHalfName)} + [1/2] ${u(n.halfAndHalf.secondHalfName)}</div>`:``}
            ${t.showItemModifiers?(()=>{let t=e(n);if(!t.hasDetails)return``;let r=[];return t.groupedSelections.forEach(e=>{let t=e.items.map(e=>u(e.label)).join(` · `);r.push(`<div style="font-size: 11px; padding-left: 8px;">${u(e.groupName)}: <strong>${t}</strong></div>`)}),t.includedItems.length>0&&r.push(`<div style="font-size: 10px; padding-left: 8px;">[INCLUYE]: ${t.includedItems.map(e=>u(e.label)).join(` + `)}</div>`),t.additionalItems.length>0&&(r.push(`<div style="font-size: 11px; font-weight: 900; padding-left: 8px; margin-top: 2px; border-top: 1px dotted #000; padding-top: 2px;">+ ADICIONALES:</div>`),t.additionalItems.forEach(e=>{let t=e.quantity>1?`${e.quantity}x `:``;r.push(`<div style="font-size: 11px; font-weight: bold; padding-left: 12px;">+ ${t}${u(e.label)}</div>`)})),r.join(``)})():``}
            ${t.highlightItemNotes&&n.notes?`<div style="font-size: 12px; font-weight: 900; background: #eee; border-left: 3px solid #000; padding: 2px 4px; margin-top: 2px;">
                    [NOTA]: ${u(n.notes).toUpperCase()}
                   </div>`:``}
          </div>
        `).join(``)}
      </div>

      <div style="text-align: center; border-top: 1px dashed #000; padding-top: 4px; font-size: 10px; font-style: italic;">
        ${t.footerNote}
      </div>
    `}let S=document.createElement(`iframe`);S.style.position=`fixed`,S.style.right=`0`,S.style.bottom=`0`,S.style.width=`0`,S.style.height=`0`,S.style.border=`0`,document.body.appendChild(S);let C=(f=S.contentWindow)==null?void 0:f.document;C&&(C.open(),C.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Impresión Térmica ${v}</title>
        <style>
          @page {
            size: ${h} auto;
            margin: 0;
          }
          body {
            margin: 0;
            padding: 4mm;
            width: ${h};
            font-family: ${_};
            font-size: ${g};
            line-height: 1.25;
            color: #000;
            background: #fff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          * {
            box-sizing: border-box;
          }
        </style>
      </head>
      <body>
        ${x}
        <script>
          window.onload = function() {
            window.focus();
            window.print();
            setTimeout(function() {
              window.frameElement && window.frameElement.remove();
            }, 1000);
          };
        <\/script>
      </body>
    </html>
  `),C.close())}export{o as a,t as c,f as i,d as n,l as o,c as r,u as s,a as t};