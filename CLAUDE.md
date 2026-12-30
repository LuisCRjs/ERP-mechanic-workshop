# ERP Taller Mecánico

ERP web para administrar un taller mecánico: clientes, vehículos, órdenes de servicio, inventario de refacciones, cobros y agenda.

## Contexto

- Al inicio lo usará **un solo taller**.
- Debe quedar **multi-tenant ready**: todas las tablas de negocio llevan `workshop_id` desde el día uno (por ahora siempre fijo), por si después se vuelve SaaS.
- Arquitectura: **monolito modular**. Nada de microservicios.

## Stack

| Capa | Tecnología |
|---|---|
| Lenguaje | TypeScript (`strict`) en front y back |
| Backend | Node.js + Hono |
| Base de datos | PostgreSQL |
| ORM | Drizzle (migraciones con drizzle-kit) |
| Autenticación | Better Auth |
| Contenedores | Docker / Docker Compose |
| Frontend | React + Vite |
| Router | TanStack Router (o React Router) |
| Formularios | React Hook Form + Zod |
| Datos de API | TanStack Query + Axios |
| UI | shadcn/ui + Tailwind CSS |
| Estado local | Zustand (solo estado de UI, nunca datos del servidor) |
| Monorepo | pnpm workspaces |

## Estructura

```
apps/
  web/                  # React + Vite
    src/features/       # una carpeta por funcionalidad (customers, vehicles, orders...)
  api/                  # Hono
    src/modules/
      customers/       # routes, service, repo
      vehicles/
      orders/
      inventory/
      payments/
      appointments/
      users/
      suppliers/       # proveedores y cuentas por pagar
packages/
  db/                   # esquema Drizzle + migraciones
  shared/               # tipos y esquemas Zod compartidos front/back
```

## Convenciones de nombres

- **Código en inglés**: tablas, columnas, módulos, carpetas, archivos, funciones, variables, tipos, rutas de la API (`/api/customers`), claves JSON y valores guardados (roles, estados de la orden).
- **Pantalla en español**: textos de la UI, mensajes de error de la API y mensajes de validación de Zod. Las etiquetas en español se asocian al valor en inglés (ej. `ROLE_LABELS`).
- **Textos para quien usa el sistema, no para quien lo programa** (2026-12-28): cada explicación dice en palabras del taller qué es o qué pasa (“Lo que el taller les debe a los proveedores”), en **una sola frase corta**, de tú. No se explica cómo funciona el sistema ni quién ve qué (“Todavía no hay fotos.” y ya); solo las confirmaciones dicen qué va a pasar. Sin “API”, “prellena”, “ligar”, “concepto”, “saldo” o “registro” si hay una palabra más común.
- **Facturar habla como el SAT** (2026-12-30): en las ventanas de factura y de complemento van sus términos con clave (Receptor, Uso de CFDI, “PUE Pago en una sola exhibición”, “03 Transferencia electrónica de fondos”; `satLabel`), no en palabras del taller.
- Excepciones: términos propios de México sin traducción natural (`rfc`, CFDI, PAC) y nombres impuestos por librerías (Better Auth).
- Commits en inglés; la conversación y los comentarios, en español.

## Reglas de arquitectura

- **Un módulo no toca las tablas de otro.** Se comunican llamando al servicio del otro módulo (ej. `ordenes` usa el servicio de `inventario` para descontar stock, nunca un UPDATE directo).
- **Esquemas Zod en `packages/shared`**, usados tanto en formularios como en validación de la API.
- **Dinero**: `numeric` en Postgres (o centavos en entero). Nunca `float`.
- **Inventario como libro de movimientos** (entradas, salidas, ajustes). El stock se calcula/deriva de los movimientos.
- **Partidas de orden guardan el precio del momento**; cambiar un precio no altera órdenes pasadas.
- **Órdenes de servicio como máquina de estados**:
  `reception → diagnosis → quote → approved → in_progress → finished → delivered` (+ `cancelled`).
- Partidas de orden de tipo `part` o `labor`.
- **Bitácora de auditoría**: quién cambió qué y cuándo.
- Roles: `admin`, `reception`, `mechanic`, `cashier` (en pantalla: Administrador, Recepción, Mecánico, Caja).

## Infraestructura (fase inicial, un taller)

- **AWS Lightsail**, una instancia (~2 GB RAM) con Docker Compose:
  - **Caddy**: HTTPS automático, sirve el build estático de Vite y hace proxy de `/api` a Hono.
  - **api**: Hono.
  - **postgres**: con volumen persistente.
- **S3**: fotos de vehículos, PDFs (cotizaciones/órdenes) y respaldos.
- **Respaldos**: `pg_dump` diario por cron a S3 (retención 30 días) + snapshots de Lightsail. Probar restauración.
- **Deploy**: GitHub Actions → build de imagen → GHCR → SSH `docker compose pull && docker compose up -d`.
- Toda la config por variables de entorno, para migrar después sin cambiar código (Postgres → RDS, API → Fargate, front → S3 + CloudFront).

## Forma de trabajo: vertical slices

Se trabaja **una funcionalidad a la vez, de punta a punta**. No se construye "toda la base de datos" ni "toda la API" primero.

Cada slice incluye, en este orden:

1. Tablas/migración en Drizzle (solo las que el slice necesita).
2. Esquemas Zod en `packages/shared`.
3. Endpoints en Hono (módulo correspondiente).
4. Pantalla(s) en React (`apps/web/src/features/<feature>`).
5. Tests (Vitest) de la lógica del slice.
6. Usable en el navegador (en local hasta la fase de deploy).

**Un slice está terminado solo si alguien puede usarlo en el navegador.** No se empieza el siguiente hasta cerrar el actual.

### Orden de slices

**Slice 0 — Esqueleto andando (walking skeleton)**
Monorepo pnpm, Docker Compose local (Postgres), Hono con `/health`, Vite + React + Tailwind + shadcn/ui mostrando una página, Drizzle conectado, `workshops` con un taller semilla, GitHub Actions y primer deploy a Lightsail con Caddy.

**MVP**
1. Login y usuarios con roles (Better Auth).
2. Clientes: alta, búsqueda, edición.
3. Vehículos ligados a un cliente.
4. Recepción: crear orden de servicio para un vehículo (estado `reception`).
5. Partidas y cotización (refacción / mano de obra, totales) + PDF.
6. Flujo de estados de la orden hasta `entregada` + bitácora de auditoría.

**Después del MVP**
7. Catálogo de refacciones y entradas de inventario.
8. Salidas de inventario desde partidas de orden.
9. Proveedores, cuentas por pagar y entrada desde XML.
10. Cobros: pagos parciales y anticipos.
11. Facturación CFDI vía PAC.
12. Agenda de citas.
13. Reportes.
14. Avisos por WhatsApp.

## Siguiente paso

**El ERP debe estar impulsado por IA**: todo lo que la IA pueda facilitar, se facilita. Patrón: **la IA propone y el usuario confirma**; nunca inventa identificadores (los números de parte se validan en código contra el documento).

**Captura de facturas de proveedor con IA** (prioridad, antes del rediseño y del slice 11):
- **A. Lector + alta asistida — hecha (2026-12-16).** Ver decisiones abajo.
- **B. Gastos — hecha (2026-12-16).** Ver decisiones abajo.
- **C. Notas de crédito — hecha (2026-12-16).** Ver decisiones abajo.

~~Después: rediseño del front, pantalla por pantalla~~ **hecho (2026-12-28)**, ver abajo. Orden: detalle de la orden → recepción → listado de órdenes → clientes/vehículos → refacciones/entradas/consulta → cobros/por cobrar/por pagar → catálogos/usuarios/taller. Por pantalla: captura actual + propuesta, y se cambia con visto bueno.
**Slice 11** (facturación CFDI con **Facturapi**): hecho en local (2026-12-29); ya probado con la clave de prueba real (factura, complementos de pago y cancelar un complemento); **falta probar la cancelación de una factura**. Slices 8, 9 y 10 cerrados en local.

> **Decisiones del slice 11 (2026-12-29):** módulo `invoices`, tablas `invoices` e `invoice_sequences` (folio `FAC-000012`). **Una factura vigente por orden**, terminada o entregada; no se edita. Factura Administrador, Recepción y Caja; **solo el Administrador la cancela** (motivos 02 y 03) y después se puede hacer otra con otro folio. Con factura, **la orden no regresa ni se cancela** (código `invoice` en `statusBlocker`), pero sí se entrega. Quien timbra está detrás de `InvoicingProvider` (`provider.ts`); solo `facturapi.ts` sabe que es Facturapi (`fetch` + Zod, sin SDK). Sin `FACTURAPI_KEY` responde 503 y lo demás funciona igual; la clave decide si es de prueba o real.
> - **Timbrar** (`stamping.ts`): se guarda la factura `pending` con la orden bloqueada → borrador allá → se compara el total (`invoiceTotalTolerance`, centavos) → se timbra. Si la rechazan queda `failed` y se reintenta **con el mismo folio**; si no se sabe qué pasó queda `pending` y **"Revisar"** lo averigua con el id del proveedor: nunca se timbra dos veces.
> - **Importes**: el CFDI no tiene descuento general, se reparte por renglón al centavo (`invoiceAmounts`; lo usan también los PDFs). Lo que queda en cero no se factura.
> - **Datos fiscales** en cliente y Taller (`legal_name`, `tax_regime`, `postal_code`, `cfdi_use`; catálogos en `packages/shared/src/tax.ts`). Al facturar se guardan en el cliente, y la clave del SAT elegida, en la refacción. La clave **se elige del catálogo del SAT**, nunca se inventa; la mano de obra sin clave usa 78181500.
> - Sin RFC: genérico `XAXX010101000` con el código postal del taller. Un taller persona física en RESICO (626) no puede facturarle a empresas: falta la retención de ISR.
> - **Falta**: factura global, notas de crédito a clientes.
> - **Complemento de pago (2026-12-29)**: `payment_complements` (folio `CP-000012`), uno por cada cobro de una orden con factura PPD, **también los anticipos** (la factura salió por el total). `nextComplement` (`packages/shared/src/payment-complements.ts`) dice cuál falta, qué número de pago es y cuánto se debía; antes de timbrar el saldo se compara con `payment-summary` de Facturapi, de donde sale el IVA (su número de pago no se usa: cuenta también los cancelados). Se hace con un botón en la orden → Cobros → Factura; Facturas → **Complementos** junta los que faltan (vencen el día 5 del mes siguiente). Solo el Administrador cancela, **del más nuevo al más viejo**, y antes que el cobro y la factura. Probado con la clave de prueba real (dos pagos y una cancelación); falta repetir uno cancelado.
> - **Enviar por correo (2026-12-29)**: botón en facturas y complementos vigentes; manda el PDF y el XML al correo del cliente (si no tenía, se le guarda) y queda en el Historial. `invoices/document-mail.ts` arma el correo y `lib/mail.ts` lo manda por SMTP (`SMTP_URL`, `MAIL_FROM`; sin ellos, 503). Contestan a `workshops.email` (Taller → Datos). En el experimento no se mandan: se guardan como `.eml`.
> - **Datos del vehículo en el PDF (2026-12-30)**: al facturar se elige si van (`invoices.show_vehicle`, por omisión sí): vehículo y kilómetros. Sus complementos de pago siguen lo que se eligió en la factura; el XML nunca los lleva.
> - **Certificado (CSD) (2026-12-30)**: Taller → **Facturación** (solo Administrador; `invoices/certificate.ts`) manda el .cer, el .key y la contraseña a Facturapi, que es quien los guarda; aquí no se guardan. Antes revisa que sea del RFC del taller y no esté vencido. Facturapi solo lo acepta con la clave real (`sk_live_`): con la de prueba la pantalla solo muestra el que haya. Falta conectar la clave real y probarlo con un CSD de verdad.
> - **Logo (2026-12-30)**: uno solo para todos los PDFs (Taller → Apariencia). El navegador convierte lo que no sirve tal cual (más de 1 MB, WebP, SVG; `prepareLogo`).
> - **Catálogos del SAT (2026-12-30)**: módulo `sat`, tablas `sat_products` (52 mil claves), `sat_units` y `sat_catalog_version`; son públicos, **sin `workshop_id`**. Vienen del Excel oficial en `packages/db/data/sat-catalog.tsv.gz` y se cargan con las migraciones solo si cambió la versión; para actualizarlos, `pnpm --filter @erp/db sat:build <catCFDI_V_4_AAAAMMDD.xls>` (necesita LibreOffice). `SatKeyField` (`features/sat`) propone tres claves por el nombre y se elige una con un toque; se usa en refacciones, servicios, categorías y al facturar. `sat/vocabulary.ts` traduce cómo se dice en el taller ("mofle", "balata") a la clave: si una búsqueda sale mal, se agrega ahí. Ya no se busca en Facturapi.
> - **Timbrar, averiguar y cancelar** es lo mismo para facturas y complementos: `invoices/stamping.ts`.
>
> **PDFs (2026-12-29)**, con el formato que ya usaba el taller: **cotización**, **orden de servicio** (objetos, gasolina, dibujo para marcar golpes y firmas; `orders/order-pdf.ts`) y **factura** (`invoices/invoice-pdf.ts`, hecha **del XML timbrado**, no de la orden). Base común en `apps/api/src/lib/pdf/document.ts` (`PdfSheet`).

> **Experimento: qué comprobante lleva cada venta (2026-12-29, rama `experiment/payment-flow`, por decidir):** se prueba con **`pnpm experiment`** (http://localhost:5273; base propia `erp_experiment` que se recrea en cada arranque, Facturapi simulado). Puede correr junto con `pnpm dev`, que usa la base local y necesita las migraciones 0026 a 0029 (`pnpm db:migrate`).
> - **Regla del taller** (`saleGroup`, `packages/shared/src/sales.ts`; se calcula, no se guarda): pidió factura → **factura**; no la pidió y algo entró por terminal o a una cuenta fiscal → **público en general**; lo demás → **nota de venta**. A crédito se decide al terminar de pagar. Las notas de venta también son ingreso: cómo entran a la factura global lo dice el contador.
> - **"¿Quiere factura?"** se pregunta al cobrar (`service_orders.wants_invoice`, obligatorio en el primer cobro; propone lo que contestó ese cliente la última vez) y se cambia en la orden, sección Factura. "Cobrar y entregar" abre la factura entre el cobro y la entrega.
> - **Cobros**: formas propias (`CUSTOMER_PAYMENT_METHODS`, crédito y débito aparte); transferencia y cheque piden la cuenta (`bank_accounts`, Taller → **Cuentas**). El cobro guarda `fiscal` como era la cuenta ese día.
> - **Nota de venta** `NV-000012` (`sale_notes`, PDF en `payments/sale-note-pdf.ts`): se hace sola al cobrar una orden terminada sin factura.
> - **Facturas** con pestañas Hechas, Por facturar (todas), Público en general y Notas de venta (por mes del último cobro; `GET /api/orders/sales`).
> - **Falta si se queda**: timbrar la factura global.

> **Vista del mecánico (2026-12-26):** un **mecánico responsable por orden** (`service_orders.mechanic_id`), que asignan Administrador, Recepción o Caja en el detalle de la orden (`PUT /api/orders/:id/mechanic`). El mecánico **solo ve sus órdenes** (lo ajeno responde 404; candado `visible` en `orders/service.ts`), en `/work` y `/api/work`, **sin precios, saldos ni teléfono del cliente** (`WorkOrder`, `packages/shared/src/work-orders.ts`); no entra a `/api/orders`. **Su menú es solo Mis órdenes y Refacciones** (2026-12-28; `MECHANIC_ITEMS` y `canVisit` en `app-shell/navigation.ts`): cualquier otra dirección lo regresa a `/work`, y la API le niega clientes, vehículos, servicios y listas de precios. Mueve la orden recepción → diagnóstico → cotización y aprobada → en proceso → **terminada** (salen las refacciones); aprobar, regresar, cancelar y entregar son del mostrador (`MECHANIC_STEPS` en `order-status.ts`). **También el preventivo pasa por revisión previa**: el mismo campo `diagnosis` guarda la falla o lo que encontró al revisar, y sin él no puede mandarla a cotizar. **Avances** en `order_notes` (solo inserciones). El mostrador ve y escribe ambos en la pestaña **Trabajo**. Todo va al Historial.
>
> **Trabajo del mecánico (2026-12-26):** `orders/work.ts` + `work-repo.ts`, esquemas en `packages/shared/src/work-tracking.ts`; todo es **interno del taller** (no sale en el PDF). **Tiempo**: `order_work_sessions`; empieza solo al pasar a En proceso y para al pausar (motivo obligatorio), terminar, cambiar de estado o de mecánico. **Una sola orden activa por mecánico** (índice único): empezar otra pausa la anterior; sigue contando con el celular guardado. Si quedó corriendo desde otro día (`stale`), el mecánico debe pausarla e indicar a qué hora paró antes de terminar o empezar otra. **Tareas**: mano de obra marcada como hecha (`order_items.done_at`); terminar con tareas sin marcar solo avisa. **Lista de revisión**: puntos fijos (`INSPECTION_AREAS`), bien / pronto / urgente con nota, **opcional**, se guarda con cada toque. **Fotos** (falla / trabajo terminado): el navegador las reduce a 1600 px; el archivo va a S3 (`PHOTOS_BUCKET`) o, en desarrollo, a `.data/photos` (`PhotoStorage`), y la base solo guarda la llave; en producción sin bucket responde 503. Las borra su autor o el Administrador. **Historial del vehículo** (`GET /api/work/:id/visits`): visitas terminadas, sin precios ni cliente. **Avisos** (`features/work/work-news.ts`): asignada, autorizada, regresada o llegó una pieza; consulta cada 30 s, y lo ya visto se recuerda por dispositivo. El mostrador lo ve en **Trabajo** y en Inicio → **En proceso** (`GET /api/orders/floor`). El diagnóstico se queda en texto libre, sin IA (decisión del usuario).
>
> **Pedido del mecánico (2026-12-26):** el mecánico pide piezas y mano de obra **en genérico** ("Filtro de aceite × 1"; botones de `COMMON_DRAFTS` o texto libre), sin ver productos ni precios; **el mostrador lo cambia por el producto real** ("Elegir producto", que abre la partida con la búsqueda hecha) o no lo agrega, con motivo que el mecánico ve. Tabla `order_item_drafts` (`orders/item-drafts.ts`, `packages/shared/src/item-drafts.ts`): pendiente = sin partida ni motivo; si se borra la partida, vuelve a pendiente. Con algo pendiente **no se marca enviada ni se termina** la orden. Lo pedido con la cotización ya enviada o autorizada sale en Inicio → **El mecánico pidió algo más** y avisa en pantalla.
>
> **Pendientes del mostrador, parte A (2026-12-26):** en Inicio (Administrador, Recepción y Caja), listas **Sin mecánico** (recepción, diagnóstico, aprobada o en proceso sin asignar; ahí mismo se asigna) · **Por cotizar** → **Esperando autorización** → **Listas para entregar**, la que más lleva esperando primero. Se deducen de la orden (`pendingKind`, `packages/shared/src/pending-orders.ts`): `quote_sent_at` ("Ya la envié al cliente", exige partidas) y `status_changed_at`. Cotiza y compra **quien esté libre**: **"Lo tomo yo"** (`taken_by_id`; lo suelta quien lo tomó o el Administrador); cambiar de lista limpia ambos. `usePendingNotice` consulta `GET /api/orders/pending` cada 30 s: contador en Inicio y aviso al llegar una orden por cotizar. El diagnóstico se ve arriba de la cotización.
>
> **Seguimiento de piezas, parte B (2026-12-26):** cada refacción de una orden aprobada está *en almacén* / *por pedir* / *pedida* / *ya llegó*. **La situación se calcula**, no se guarda: `allocatePart` (`orders/allocation.ts`) reparte la existencia por orden de aprobación (`service_orders.approved_at`; lo que llegó para una orden es de esa orden). Solo se guarda lo pedido, en `order_part_requests` (`ordered` → `arrived`, o `rejected` / `cancelled`; `captured_at` = su entrada ya está registrada). Se pide de inmediato, sin exigir anticipo, a **un proveedor** (se propone el preferido ★ o el último), por **WhatsApp** (se arma el mensaje y se abre `wa.me`; el sistema no envía nada) o **van por ella**, con fecha prometida. **"Ya llegó"** deja instalar sin factura. Al **aplicar una entrada** del mismo proveedor, sus renglones reciben y capturan lo pedido en la misma transacción (`createPartRequestCapture`, conectado en `app.ts`); si llega una parte, el pedido se divide; cancelar la entrada lo deja otra vez por capturar. La captura muestra lo que se espera del proveedor. El mecánico empieza con piezas faltantes pero **no termina hasta que lleguen todas** (al mostrador solo se le avisa) y reporta **"No le queda"** con nota: vuelve a faltar y queda por devolver (*se devolvió* / *se queda en almacén*; la nota de crédito se registra aparte). Si costó más que al cotizar (`order_items.unit_cost`), **el Administrador** respeta el precio o la regresa a Cotización, conservando `approved_at` y sus piezas. Rutas en `/api/orders/parts` y `POST /api/work/:id/items/:itemId/reject`; listas en Inicio (`pending-parts.tsx`) y en Trabajo. No se aceptan refacciones del cliente; las piezas extra se anotan en Avances.
>
> **Paquetes de servicio (2026-12-28):** Inventario → **Paquetes** (`service_packages`, módulo `services`; los editan Administrador, Recepción y Caja). Llevan piezas y mano de obra **en genérico**, sin marca ni precio. En la cotización, **"+ Paquete"** los agrega como renglones por elegir (`order_item_drafts.package_name`, copia del nombre: cambiar o borrar el paquete no toca las órdenes). `useDraftSuggestions` propone la refacción que le queda al vehículo (`suggestPart`: mismo nombre o categoría, primero con existencia) o el servicio del catálogo que se llama igual; el mostrador agrega uno por uno o **todos los sugeridos**. Lo de un paquete se quita sin motivo; lo que pidió el mecánico, con motivo.
>
> **Sigue:** que la IA proponga partidas a partir del diagnóstico (por confirmar con el usuario). Luego: WhatsApp, agenda, reportes; la facturación CFDI al final.

> **Detalle de la orden rediseñado (2026-12-28):** el **folio es el título**; debajo, la barra con el carrito y el **siguiente paso en un solo botón** (`next-step.tsx`; fijo abajo en celular), y secciones separadas de Vehículo, Cliente y dinero (`order-header.tsx`). Antes de autorizarse dice “Cotizado, sin autorizar”, nunca “Debe”. **“Cobrar y entregar”** abre el cobro y, si queda pagada, la confirmación de entrega; a crédito, solo el Administrador. Editar recepción, cancelar y reabrir van en el menú “⋯”. La pestaña abierta va en la dirección (`?tab=`).

> **Rediseño de todas las pantallas (2026-12-28):** el **folio es el título** y el vehículo va aparte, en todos lados.
> - **Estados**: `OrderStatusBadge` (ícono, texto y color); Cotización se muestra como "Por cotizar" o "Espera al cliente" según `quoteSentAt`.
> - **Inicio**: cada lista tiene su acción; el aviso de falla del sistema sale en cualquier pantalla y solo si algo falla.
> - **Entradas**: "Guardar y meter al almacén" (dos llamadas; si falla la segunda queda en borrador y se reintenta). **Alta de refacción**: lo básico (con la clave del SAT) a la vista y **todos** los demás campos en "Más datos".
> - **Buscador general** (`features/search`, Ctrl K): folio, placas, cliente y refacción; el mecánico no lo tiene. **Taller** en pestañas Datos, Apariencia e Importar.
> - **Celular**: ninguna pantalla se desborda a 390 px. `touch:` (menos de 640 px o dedo, `index.css`) da 44 px a botones y campos.
> - Las constantes que usa una ruta (pestañas, filtros) van **fuera del archivo de la página**: si no, la página entera entra en la carga inicial.

> **Una sola regla para cada cosa (2026-12-28):** antes de repetir una de estas, usa su módulo:
> - **Estado de la orden**: solo lo cambia `moveOrder` (`orders/status.ts`: tiempo del mecánico, almacén, aprobación e historial); qué lo impide lo dice `statusBlocker` (`packages/shared/src/order-status.ts`), en la API y en la pantalla.
> - **Lo que se debe a proveedores**: `suppliers/debt.ts`. Pagar, abonar una nota y cancelar una entrada o gasto bloquean **primero al proveedor** y después el documento.
> - **Captura de documentos de proveedor** (entrada, gasto, nota): `useSupplierDocument` y `SupplierField` (`features/suppliers/supplier-document.tsx`); repartir entre facturas, `allocations.tsx`.
> - **Importes mientras se escriben**: `hundredthsOf` (`money.ts`), que lee "$1,000" igual que la API.
> - **Qué refrescar al guardar**: `refresh(qc, 'receipt')` (`apps/web/src/lib/refresh.ts`), no llaves de otra funcionalidad a mano.
> - **Del catálogo a la partida**: `itemFromPart` / `itemFromService` (`features/orders/catalog-item.ts`); también para lo que proponga la IA.
> - **Cotizado, Debe o Pagada**: `orderMoney` (`features/orders/order-money.ts`). **Avanzar, cobrar y entregar**: `useOrderActions` (`order-actions.tsx`).
> - **Listas** (tabla que en angosto son renglones): `DataList` (`components/data-list.tsx`); vacías, `EmptyState`. Cantidades con unidad: `formatPartQuantity`.
> - **Salir sin guardar**: `useUnsavedChanges` en pantallas, `useCloseGuard` en ventanas (`components/unsaved-changes.tsx`).
> - **Título de la pestaña del navegador**: `app-shell/page-title.tsx`; una ruta sin título no compila.
> - **Permisos**: tabla `PERMISSIONS` y `can(rol, permiso)` (`packages/shared/src/permissions.ts`); `requirePermission` en rutas de la API y de la pantalla.

> **Notas de crédito, parte C (2026-12-16):** en el módulo `suppliers` (`credit-notes.ts`), tablas `supplier_credit_notes` (folio `NC-000012`, `credit_note_sequences`), `supplier_credit_note_lines` y `supplier_credit_allocations`. **Saldo de cada factura = total − pagos − notas** (`Payable.credited`); `paidFor` cuenta pagos y notas. Cada concepto es **devolución de piezas** (entrada + refacción + cantidad: **sale del almacén** al costo con que entró, movimiento `supplier_return`, `stock_movements.credit_note_id` sin llave foránea; no pasa de lo que entró menos lo ya devuelto) o **descuento/bonificación** (solo dinero). La nota se **abona** a facturas a crédito del proveedor (por omisión las que relaciona el CFDI); lo que no, queda **a favor** (`Supplier.credit`) y se aplica después ("Aplicar saldo a favor"). No se edita; **solo el Administrador la cancela** (con motivo): sus abonos dejan de contar y las piezas regresan (`supplier_return_cancel`). Registran y aplican Administrador y Caja. Una entrada con piezas devueltas no se cancela. `cfdi_uuid` evita registrarla dos veces. **IA**: `POST /api/suppliers/credit-notes/match` reconoce proveedor, facturas relacionadas y, por concepto, la pieza devuelta por clave del proveedor o número de parte; lo que quede lo propone la IA (`AiClient.matchReturns`) **eligiendo solo entre las piezas de las entradas relacionadas** (candado en `checkReturnMatch`). La pantalla de entrada o gasto que recibe un CFDI tipo E ofrece "Registrar nota de crédito" (estado del router `creditNoteFromInvoice`). Pantallas: Compras → **Notas de crédito** (lista, alta con "Cargar nota", detalle con aplicar y cancelar); Por pagar y el proveedor muestran lo que hay a favor.

> **Gastos, parte B (2026-12-16):** módulo `expenses`, tablas `expenses` (folio `GA-000123`, `expense_sequences`) y `expense_lines` (concepto e importe sin IVA). Categorías fijas `EXPENSE_CATEGORIES` (combustible, alimentos, servicios externos, herramienta y equipo, mantenimiento del taller, renta, servicios básicos, papelería y limpieza, fletes, otros); la **herramienta para el taller es gasto**. Total = suma de conceptos + IVA (propuesto 16%, editable: combustible con IEPS, exentos); desde la factura completa el IVA es lo que falta para su total. Proveedor obligatorio (Mostrador para sueltos). De contado o a crédito; **a crédito entra a Por pagar**. Se edita mientras no tenga pagos; **solo el Administrador cancela** (con motivo) y no si tiene pagos. Registran Administrador, Recepción y Caja. `cfdi_uuid` evita registrar dos veces la misma factura. **Por pagar generalizado**: `Payable` y los abonos son de un documento `{ kind: 'receipt' | 'expense', documentId }`; `supplier_payment_allocations` tiene `receipt_id` o `expense_id` (uno). Los proveedores consultan `documents.creditDocuments` (entradas de `inventory` + gastos de `expenses`, armado en `app.ts`). La IA propone `expenseCategory` por concepto. En la entrada, un concepto que es gasto se **"Pasa a gasto"**: al guardar la entrada se abre el gasto llenado con esos conceptos (estado del router `expenseFromInvoice`); si toda la factura es gasto se ofrece **"Registrar como gasto"** sin entrada. Pantallas: Compras → **Gastos** (por mes, resumen por categoría, búsqueda), alta/edición con "Cargar factura (XML o PDF)", detalle con cancelar.

> **Captura de facturas con IA, parte A (2026-12-16):** la entrada acepta **XML, PDF o los dos** ("Cargar factura", selección múltiple: si viene el XML se usa ese y el PDF no se manda a la IA; `pickInvoiceFile`). El XML se sigue leyendo en el navegador (`features/inventory/cfdi.ts`, ahora con tipo de comprobante, CFDI relacionados, `ClaveProdServ` y `ClaveUnidad`); el PDF lo lee la IA (`POST /api/inventory/receipts/read-pdf`) con la misma forma (`purchaseDocumentSchema`, `source: 'pdf'` y aviso de revisar). Notas de crédito, pagos, traslados y nómina se avisan y no se capturan como entrada (todavía). Para los conceptos no reconocidos, `POST /api/inventory/receipts/propose` devuelve por concepto: refacción o **gasto**, nombre limpio, marca, número, categoría, unidad, vehículos y avisos, ligados a marca/categoría/refacción existentes; "Dar de alta así" abre el alta prellenada (crea marca y categoría si faltan) y después liga los vehículos. **Módulo `ai`** (`apps/api/src/modules/ai/`): único que habla con el proveedor (`AiClient`; hoy Anthropic, `claude-haiku-5-5`, salidas estructuradas con Zod); candados en `service.ts` (número o clave que no aparezca tal cual en el concepto se quita con aviso; categoría solo de la lista: las del taller + `SUGGESTED_PART_CATEGORIES`). Sin `ANTHROPIC_API_KEY` responde 503 y la entrada funciona como antes; con `AI_REPLAY_DIR` repite respuestas grabadas (desarrollo). Los prompts se prueban primero en `scripts/invoice-ai/` (Workbench o subagentes con Haiku).
> Vite: el proxy de `/api` lee `API_URL` (por defecto `http://localhost:3000`).

> **Tema configurable (2026-12-16):** cada taller elige su **color de marca** (`workshops.brand_color`, `#rrggbb`, null = gris) en Taller → Color del taller (`PUT /api/workshop/appearance`, solo Admin), con vista previa en vivo. De ese color `brandPalette` (`packages/shared/src/brand-theme.ts`) deriva `--primary`, `--primary-foreground`, `--ring`, `--brand` (texto de marca) y `--brand-soft` (fondo suave) para claro y oscuro, siempre con contraste WCAG suficiente; también lo usa el PDF. Claro/oscuro/sistema lo elige **cada usuario** en su menú (Zustand, `src/lib/theme.ts`); `public/theme-init.js` aplica ambos antes de pintar. **En el front no se usan colores fijos de Tailwind** (`text-green-600`, `bg-amber-50`…): solo tokens (`primary`, `brand`, `brand-soft`, `success`, `warning`, `destructive`, `muted`…). Excepciones: ilustraciones (luces del carrito) y estrellas de preferida.

> **Decisiones del slice 10 (2026-12-15):** módulo `payments`, tabla `customer_payments`: **cobros y devoluciones, siempre de una orden** (sin saldo a favor suelto del cliente). Un **anticipo** es un cobro antes de terminar y puede pasar del total; terminada o entregada, el cobro no pasa del saldo. Saldo = total (0 si está cancelada) − cobros + devoluciones (`orderBalance`); lo que sobra **se devuelve** con una devolución (no pasa de lo que está a favor). Cobran Administrador, Recepción y Caja; **solo el Administrador cancela** un cobro (con motivo); no se editan. La orden guarda su **`total`** (lo recalcula `orders` en la misma transacción que cambia partidas o descuento) y **`delivered_at`**. **Entregar con saldo**: solo el Administrador, con motivo (a crédito, confirmado tras probarlo; la bitácora guarda `creditBalance`). Cobros y cancelaciones van al Historial de la orden. Pantallas: sección **Cobros** en la orden (en efectivo, "Recibido" solo calcula el cambio y no se guarda, pero si es inválido o menor que el importe bloquea el cobro y ofrece "Cobrar solo lo recibido"), **Por cobrar** (entregadas con saldo, `GET /api/orders/receivables`) y **Cobros** (resumen por fecha y forma de pago, sin cierre ni arqueo). Sin recibo PDF por ahora. `orders` y `payments` se consultan con `createOrderPayments` / `createOrderBilling` sobre la misma conexión (el cobro bloquea la fila de la orden).

> **Decisiones del slice 9 (2026-12-15):** módulo `suppliers` (proveedores + cuentas por pagar). Las **entradas son la compra**: proveedor del catálogo **obligatorio** (hay un proveedor "Mostrador" por taller para compras sueltas, que no se renombra ni desactiva); la migración convirtió los nombres escritos a mano en proveedores. Entrada **de contado o a crédito** (vencimiento propuesto con los días de crédito del proveedor); lo que se debe = total de la factura capturado o subtotal + IVA (`purchaseTotal`). **Cuentas por pagar** derivadas: entradas a crédito aplicadas menos pagos vigentes; un **pago se reparte entre facturas** (`supplier_payment_allocations`), no se edita, solo el Administrador lo cancela (con motivo); una entrada con pagos no se cancela. Pagan y ven saldos Administrador y Caja; Recepción captura proveedores. **Costo por proveedor** en `part_suppliers` (módulo `inventory`): último costo y fecha se recalculan de las entradas aplicadas; clave del proveedor y un preferido (★) por refacción. **Entrada desde XML (CFDI)**: el navegador lee el XML (`features/inventory/cfdi.ts`, sin librerías), `POST /api/inventory/receipts/cfdi-match` reconoce proveedor por RFC y conceptos por la clave del proveedor (aprendida al guardar) o número de parte si es único; `cfdi_uuid` evita capturar dos veces la misma factura. Sin órdenes de compra.
> Los formularios que se abren en un diálogo dentro de otro formulario detienen la propagación del submit (React lo pasa a través del portal).

> **Decisiones del slice 8 (2026-12-15):** las refacciones del catálogo **salen al llegar a terminada o entregada** (`order_out`, al último costo) y **se reponen** si la orden regresa a en proceso (`order_return`, al costo con que salieron). Al **cancelar una terminada** se marca pieza por pieza cuáles regresan (`returnItemIds`, obligatorio aunque vaya vacío); las demás se quedan como salida, y si se reabre solo vuelven a salir las que regresaron. Regla en `stockEffect` (`packages/shared/src/order-status.ts`); el módulo `orders` compara lo que debe haber salido por partida con lo que ya salió y le pide al almacén la diferencia (`createOrderStock` en `inventory/service.ts`, en la misma transacción que el cambio de estado). `stock_movements` guarda `order_id` y `order_item_id` sin llave foránea. Con la orden terminada o entregada **la cotización (partidas y descuento) queda bloqueada** (`isQuoteEditable`); la recepción sigue editable mientras no esté cerrada. La existencia puede quedar negativa (el diálogo lo avisa). La bitácora del cambio de estado guarda lo que salió y regresó. Las órdenes terminadas antes del slice 8 no tienen salidas. **"Usadas en este modelo"**: refacciones de órdenes terminadas/entregadas de vehículos del mismo modelo (`fit: 'used'`, con veces y años), calculado de las órdenes sin tabla extra.

> **Decisiones del slice 7b (2026-12-15):** marcas y modelos de vehículo como catálogo (`vehicle_makes`, `vehicle_models`, módulo `vehicles`) que **crece solo**: al guardar un vehículo, la marca/modelo escritos se ligan al existente sin importar mayúsculas o se dan de alta, y el vehículo guarda el nombre del catálogo. El motor sigue en texto; **sin catálogo de motores**. Aplicaciones manuales en `part_applications` (refacción, modelo, años desde/hasta opcionales, nota), editables en el detalle de la refacción. `GET /api/inventory/parts/for-vehicle` devuelve las capturadas para el modelo y año (o el vehículo) y sus equivalentes.
> **Captura intuitiva (2026-12-15):** pantalla **Consulta** (`/lookup`, por placas o marca/modelo/año, piezas por tipo, "+ Agregar pieza a este vehículo"); en la refacción, **"Le queda a"** como etiquetas con listas Marca ▾ → Modelo ▾ → Años ▾ y **equivalentes como tarjetas** ("+ Ligar equivalente" busca otra refacción; ★ = marca preferida). En la cotización: el buscador marca "✓ Le queda", muestra lo que se le puso antes al mismo vehículo y ofrece "Guardar que le queda al <modelo>" al usar una pieza no ligada. En el listado se marcan equivalentes en lote. Ligar equivalentes = agregar a las demás el número de parte de la primera como referencia (compartir número = equivalentes, automático). Al dar de alta una refacción que comparte número se avisa y se puede deshacer. Importación CSV (desde Excel) de aplicaciones y equivalencias en **Catálogos**.

> **Decisiones del slice 7a (2026-12-15):** módulos `inventory` (refacciones, marcas, categorías, listas de precios, entradas, libro de movimientos) y `services` (mano de obra). **Equivalencias por número de referencia** (`part_references`, original `oe` u otra marca `alt`, comparados sin guiones: `partNumberKey`), sin grupos. **Precio por refacción y por lista** (`part_prices`): con margen = último costo × (1 + margen), se recalcula al aplicar entradas; sin margen = precio fijo. El margen de la lista solo prellena. Costo = **último costo** (sin promedio). Entradas borrador → aplicada → cancelada (solo Admin; regresa existencia y el costo anterior según la bitácora). Ajustes solo Admin; la existencia puede quedar negativa. `stock_balances` se actualiza en la misma transacción que el movimiento. El mecánico ve existencias, no costos ni precios. Toda partida nueva de refacción exige `partId` del catálogo (alta rápida desde la cotización); el precio sale de la lista del cliente (`customers.price_list_id`).
> Drizzle escribe columnas sin tabla en consultas de una sola tabla: en subconsultas correlacionadas usa `outer('tabla','columna')` (ver `apps/api/src/modules/inventory/repo.ts`).

> **Decisiones del slice 6 (2026-12-15):** la orden **avanza uno o varios pasos** y **regresa solo uno**; se cambia **haciendo clic en la estación** de la barra de estados (un carrito viaja a la nueva estación, o se echa de reversa si regresa) y todo cambio se confirma en un diálogo (nota opcional). **Cancelar**: Administrador, Recepción o Caja, desde cualquier estado abierto, con **motivo obligatorio**; la orden guarda `statusBeforeCancel` y `cancelReason`. **Reabrir** (entregada → terminada, cancelada → el estado que tenía): **solo Administrador**, con motivo. Reglas en `packages/shared/src/order-status.ts`; `POST /api/orders/:id/status` manda `from` y se rechaza con 409 si la orden ya cambió.
> **Bitácora**: módulo `audit`, tabla genérica `audit_log` (entidad, acción, actor, `data` jsonb; solo inserciones). Se escribe en la **misma transacción** que el cambio (ver `orderUnit` en `apps/api/src/app.ts`). De la orden se registra: creación, edición de recepción (campos antes/después), partidas, descuento y cambios de estado; se ve como **Historial** en el detalle (`GET /api/orders/:id/history`).
> Las migraciones llevan `when` adelantado a mano en `meta/_journal.json`: al generar una nueva, ponle el último `when` + 1000 o drizzle no la aplica.

> **Decisiones del slice 5 (2026-12-15):** precios **sin IVA** + IVA 16% al final; dinero como `numeric(12,2)` en Postgres y texto decimal ("1234.50") en la API, cálculos en centésimas enteras (`packages/shared/src/money.ts`). Partidas en texto libre (el catálogo llega en el slice 7): refacción (cantidad × precio) o mano de obra a precio fijo o por horas × tarifa (se propone la del taller, editable). Descuento % por partida + descuento global (% o monto) antes del IVA. Datos del taller y logo (en la base, `bytea`) en la pantalla **Taller**, solo Administrador. PDF con pdfkit en el servidor (`GET /api/orders/:id/quote.pdf`); no cambia el estado de la orden. Partidas editables mientras la orden no esté cerrada.
> pdfkit va dentro del bundle de esbuild: las fuentes se registran con `registerStdFonts` y `scripts/build.mjs` copia `data.trie` (unicode-properties) junto a `dist/index.js`; sin ese archivo la API no arranca.

> **Decisiones del slice 4 (2026-12-15):** folio consecutivo por taller (`OS-000123`, tabla `order_sequences`); un vehículo puede tener varias órdenes abiertas; la recepción captura **motivo** (`reason`, opcional) y kilometraje (obligatorio) a la vista; gasolina, checklist fijo + otros objetos y daños van en una sección que se contrae y son opcionales. Órdenes solo para Administrador, Recepción y Caja (el Mecánico tiene su propia vista, ver arriba). La recepción se puede editar mientras la orden no esté cerrada; por ahora "cerrada" = `delivered`/`cancelled`, y cuando existan nota de venta o factura, esas también la cerrarán.
> Recepción en **página completa** (`/orders/new`, `/orders/:id/edit`), no en ventana. Si el vehículo no está registrado se da de alta ahí mismo, y si el dueño tampoco, con el formulario completo de cliente: cliente, vehículo y orden se guardan en **una transacción** (los servicios de cada módulo corren sobre la misma conexión; ver `orderUnit` en `apps/api/src/app.ts`).

> **Decisión (2026-12-17):** el deploy se **adelanta** como entorno de prueba, sin datos reales: Lightsail con IP estática, GHCR y SSH (`.github/workflows/deploy.yml`, encendido con `DEPLOY_ENABLED=true`), respaldos con `deploy/backup.sh` y restauración probada **antes** de meter datos reales. La guía se quitó del repo; sigue en el historial (`git show 505cb51:docs/deploy.md`). Se queda en Lightsail (Amplify y el AWS Agent Toolkit se descartaron).

> **Decisión anterior (2026-12-15), reemplazada arriba:** el deploy a AWS se hace **al final**. Mientras tanto, cada slice se da por terminado cuando funciona en el navegador **en local** (`pnpm dev`, y el stack de producción con `docker-compose.prod.yml` en local). El Slice 0 quedó cerrado en local; el deploy de Lightsail, GHCR y respaldos a S3 queda pendiente para el final.

## Pendientes

- ~~Elegir PAC~~ → **Facturapi**. Antes de facturar de verdad: probar con la clave de prueba, subir el CSD en Facturapi y decidir desde qué folio se sigue (`invoice_sequences.last_number`).
- ~~TanStack Router vs React Router~~ → **TanStack Router** (rutas tipadas, se integra con TanStack Query).
- Correr `deploy/aws-setup.sh` en AWS CloudShell (buckets de fotos y respaldos, usuarios IAM y correo con SES; imprime lo que va en `.env`), poner los registros en el DNS y pedir a Amazon que active el correo. Se comprueba con `pnpm check:services [correo]`. Hasta ahora solo se ha probado con un AWS simulado.
- Deploy a Lightsail + GHCR + respaldos `pg_dump` a S3 (al final).
