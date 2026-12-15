# Slice 7: modelo de datos (propuesta)

Todas las tablas llevan `id uuid`, `workshop_id` y `created_at`/`updated_at` (salvo las de solo inserción).
Dinero de venta `numeric(12,2)`; costos `numeric(12,4)`; cantidades `numeric(12,3)`.

## Idea central

- **Equivalencias por número original (OE)**, no por grupos: dos refacciones son equivalentes si comparten un número de referencia. Una pieza puede reemplazar varios originales (un Fram que sirve para Tsuru y Sentra).
- **Compatibilidad aprendida de las órdenes**: lo que se instaló en un carro queda como dato de compatibilidad sin capturar nada. La captura manual es opcional: modelo + años + nota. Sin catálogo de motores.

## Slice 7a

### Módulo `inventory` (refacciones y existencias)

| Tabla | Columnas clave | Notas |
|---|---|---|
| `locations` | name, is_default | Semilla: "Almacén principal". No se ve en pantalla todavía. |
| `brands` | name (único por taller), priority | Gonher, Fram, NGK… La prioridad ordena los equivalentes: la marca preferida sale primero. |
| `part_categories` | name, sat_product_key | **Finas**, para que funcionen como tipo de pieza: "Filtro de aceite", "Balata delantera". La clave SAT por defecto se copia al crear la refacción. |
| `parts` | code (`P-000123`, auto), name, brand_id?, part_number?, part_number_key? (sin guiones ni espacios: `GP153`), barcode?, origin? (`original`/`oem`/`aftermarket`), category_id?, unit, location_text?, min_stock?, sat_product_key?, sat_unit_key?, last_cost, active, notes, search_text | Únicos: code; (brand_id, part_number_key); barcode. `search_text` con índice trigram (pg_trgm): "gp-153", "gp153" o "filtro tsuru" encuentran en ms entre 12,000. |
| `part_references` | part_id, kind (`oe` original / `alt` otra marca), brand_text?, number, number_key | "GP-153 reemplaza Nissan 15208-65F0E". Varias por refacción. Índice en `number_key`. |
| `price_lists` | name, default_margin_percent, is_default, active | Semilla: MENUDEO (default) y MAYOREO. El Admin puede agregar más. El margen de la lista **solo prellena** el de cada refacción nueva; cambiarlo no toca las existentes. |
| `part_prices` | PK (part_id, price_list_id), margin_percent?, price | **Margen propio de cada refacción en cada lista** (GP-153: menudeo 60%, mayoreo 40%; llanta: 20% / 12%). Con margen, el precio = último costo × (1 + margen) y se recalcula al aplicar una entrada. Con margen vacío, el precio es fijo y se escribe a mano. Se guarda el precio ya calculado. |
| `inventory_sequences` | PK (workshop_id, kind), last_number | Folios sin huecos para `P-` (refacciones) y `EN-` (entradas). |
| `stock_receipts` | number (`EN-000045`), status (`draft`/`applied`/`cancelled`), supplier_name, supplier_invoice, received_on, location_id, notes, applied_by/at, cancelled_by/at, cancel_reason | Proveedor en texto hasta el slice 9. |
| `stock_receipt_lines` | receipt_id, position, part_id, quantity, unit_cost | Costo sin IVA; la casilla "incluye IVA" solo convierte en pantalla. |
| `stock_movements` | part_id, location_id, type, quantity (±), unit_cost, receipt_id?, order_id?, order_item_id?, reason?, note?, created_by, created_at | **Solo inserciones.** Tipos: `initial`, `receipt`, `receipt_cancel`, `adjustment`; en el slice 8, `order_out` y `order_return`. Un CHECK por tipo valida qué referencia lleva. |
| `stock_balances` | PK (part_id, location_id), quantity | Se actualiza en la misma transacción que el movimiento (`quantity = quantity + Δ`, con bloqueo de fila). Se puede recalcular desde el libro; un test verifica que cuadre. |

**Equivalentes de una refacción**: otras refacciones con algún `number_key` en común, ya sea en sus referencias o en su propio número de parte. Se calculan con una consulta indexada y no se guardan, así que nunca se desincronizan. Se muestran ordenados por prioridad de marca.
**Búsqueda por número**: "15208-65F0E", "GP-153" o "PH-2870" encuentran la refacción y sus equivalentes.
**Costo**: solo el último costo (`parts.last_cost`). Lo actualiza cada entrada aplicada; cada movimiento guarda el costo de ese momento, y la utilidad del slice 8 sale de ahí.
**Existencia apartada**: se calcula con las partidas de órdenes `approved`/`in_progress`; no se guarda.
**Consumibles** (aceite a granel, etc.): refacciones normales con unidad litro.

### Módulo `services` (catálogo de mano de obra)

| Tabla | Columnas clave | Notas |
|---|---|---|
| `service_categories` | name, sat_product_key | Afinación, Frenos, Alineación… |
| `services` | code (`S-0001`), name, category_id?, labor_mode (`fixed`/`hourly`), price? (fijo), hours? (por horas × tarifa del taller), sat_product_key?, sat_unit_key (default `E48`), active | Precio único, sin listas: el descuento por partida cubre los casos especiales. |

### Cambios a tablas existentes

- `order_items`: + `part_id?`, `service_id?`. Desde ahora, las partidas nuevas de tipo `part` **exigen** `part_id` (lo valida la API; las partidas viejas en texto libre se conservan). El precio se toma de la lista del cliente y queda congelado en la partida.
- `customers`: + `price_list_id?` (vacío = lista por defecto).
- Alta rápida de refacción desde la partida (formulario corto).

### Permisos

| | Admin | Recepción | Caja | Mecánico |
|---|---|---|---|---|
| Ver existencia y ubicación | ✅ | ✅ | ✅ | ✅ |
| Ver precios y costos | ✅ | ✅ | ✅ | ❌ |
| Catálogo, entradas (borrador y aplicar) | ✅ | ✅ | ✅ | ❌ |
| Ajustes, cancelar entradas, listas de precios, prioridad de marcas | ✅ | ❌ | ❌ | ❌ |

## Slice 7b: compatibilidad con vehículos

| Tabla | Columnas clave | Módulo | Notas |
|---|---|---|---|
| `vehicle_makes` | name | vehicles | Crece sola: si la marca no existe al registrar un vehículo, se da de alta en ese momento. |
| `vehicle_models` | make_id, name | vehicles | Igual que las marcas. |
| `vehicles` | + make_id, model_id | vehicles | El texto actual se migra al catálogo; el motor sigue en texto (`engine`). |
| `part_applications` | part_id, model_id, year_from?, year_to?, note? | inventory | Solo captura manual y opcional: "GP-153 → Tsuru 1992–2017, motor 1.6". |

**"Piezas para este carro"** (ej. Tsuru 2012):
1. **Manuales**: `part_applications` del modelo cuyo rango de años incluye 2012.
2. **Por uso** (se activa en el slice 8): refacciones que salieron en órdenes terminadas de vehículos del mismo modelo, con cuántas veces y en qué años. Se calcula de las órdenes, sin tabla extra; el módulo `orders` expone la consulta.
3. **Equivalentes** de las anteriores por número original, ordenados por prioridad de marca.

Sin catálogo de motores: si llega un modelo nuevo con el mismo motor, la primera vez se busca por número o nombre y desde la segunda ya aparece por uso.

## Después

- **Slice 8**: salida al **terminar** la orden. Si regresa a en proceso, las piezas se reponen. Si se cancela terminada, se pregunta pieza por pieza. Con la orden terminada las partidas quedan bloqueadas (cambia la regla del slice 5) hasta reabrirla. Se activa la sugerencia "usadas en este modelo".
- **Después del 8**: kits como plantilla con renglones genéricos (por categoría: "1 filtro de aceite"), donde el sistema propone la pieza compatible con el carro.
- **Importación** de los 12,000 productos: slice propio, con limpieza. Los códigos alternos actuales pasan a `part_references`, y los duplicados se detectan por número de parte o número original compartido.

## Supuestos a confirmar

1. ~~Margen por lista~~ → **margen por refacción y por lista**, prellenado con el de la lista (decidido).
2. Más adelante: edición masiva de márgenes (ej. todas las llantas a 20%).
