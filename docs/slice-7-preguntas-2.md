# Slice 7: hoja de respuestas, ronda 2

Mismo formato: letra en `R:` (⭐ = recomendada; si la dejas vacía, tomo la ⭐).

## Ya decidido (ronda 1)

Partidas: elegir del catálogo al cotizar, que llena el precio (28A). Categorías planas (9A). Ubicación como texto (10A). Unidades fijas con 3 decimales (11A). Sin IVA en catálogo y costos (15A, 17A). Un almacén con `location_id` (19B). Existencia negativa permitida (20B). Ajustes con motivo de lista (21A). Entrada como documento `EN-000045` (22A) con proveedor en texto libre hasta el slice 9 (23B). Entrada en borrador → aplicada → cancelada (24A). Ajuste individual (25A). Mínimo opcional (26A). Toda partida de refacción viene del catálogo y pasa por inventario (27B, 31B). Apartado calculado (30A). Sin números de serie (33A). Importación después (34C). El lector de código de barras funciona solo: escanear equivale a escribir + Enter.

---

**1. Servicios (respondiste 1A, pero también 2B y "categoría aparte").** La clave SAT va en cada producto, sea refacción o servicio. Ej.: "Alineación" → 78181500 (servicio de mantenimiento de vehículos); "Filtro GP-153" → otra clave.
A⭐) Una tabla `products` con `kind` part/service y pantallas separadas ("Refacciones" / "Servicios"), cada una con sus categorías · B) dos tablas separadas · C) los servicios no van en catálogo (mano de obra en texto libre)
R:B

**2. Kits con pieza según el carro (3B).** Ej.: "Afinación mayor" en un Tsuru lleva bujía NGK BKR5E y filtro GP-153; en un Jetta, otras.
A⭐) El kit es una plantilla con renglones genéricos ("4 bujías", "1 filtro de aceite", "2 h"). Al agregarlo a la orden, el sistema propone las piezas compatibles con ese vehículo y tú eliges marca · B) un kit por vehículo (Afinación Tsuru, Afinación Jetta…) · C) el kit solo trae mano de obra
R: A
¿Cuándo? A⭐) después del slice 8 (depende de aplicaciones y salidas) · B) en el slice 7
R:A

**3. Consumibles (4B: no se controlan; 27B: todo en catálogo).** Ej.: el aceite a granel se cobra 4.5 L, pero nadie lleva su existencia.
A⭐) Están en el catálogo (precio, clave SAT) con la casilla "sin control de existencia": se cobran, pero no generan movimientos · B) se controlan como cualquier refacción
R:B

**4. Equivalencias (5 y 7).** Ej.: grupo "Filtro aceite Tsuru 1.6" = Gonher GP-153 ⭐principal $45 · Fram PH-2870 $70 · Nissan 15208-65F0E $180. Buscas "PH-2870" y ves las 3 con su existencia.
A⭐) Grupos de equivalencia: cada producto está en un solo grupo como máximo, uno es el principal y las aplicaciones se capturan una vez por grupo, no por cada marca · B) equivalencias de par en par (A≈B, B≈C; se enreda: ¿A≈C?) · C) sin equivalencias
R:A

**5. Tipo de pieza.** Ej.: Original (agencia), OEM, Genérica.
A⭐) Campo de lista fija en el producto · B) no hace falta (basta la marca)
R:A

**6. Códigos (5 quedó sin letra).** Ej.: buscas "gp-153" y aparece.
A⭐) Número de parte opcional y único por marca (Gonher + GP-153), código interno automático `P-000123` y código de barras opcional. La búsqueda encuentra por número de parte, nombre, marca, código o barras · B) código interno manual y obligatorio
R:A

**7. Aplicaciones estructuradas (8C).** Hoy los vehículos guardan marca y modelo como texto ("nissan", "NISSAN", "Tsuru II"), así que no se pueden cruzar con las piezas.
A⭐) Catálogo de marcas y modelos (módulo `vehicles`). La aplicación es modelo + años desde/hasta + motor opcional, y los vehículos pasan a elegir marca/modelo del catálogo (migro el texto actual). Así funciona "piezas compatibles con este carro" · B) aplicaciones en texto; coincidencia aproximada
R:que sea un catalogo pero igual si no se encuentra la marca que pueda quedar como texto, o hay de donde sacar ese catalogo y se vaya actualizando

**8. Unidad de compra (12B).** Ej.: compras una caja de 10 bujías y vendes por pieza.
A⭐) Unidad base + una unidad de compra opcional con factor (caja = 10). En la entrada eliges caja o pieza · B) varias unidades de compra por producto (caja de 10, blíster de 4…)
R:no la verdad la mayoria se compra por pieza aunque venga por caja

**9. Precio (13 "C y B").** Ej.: los filtros se calculan solos a costo + 60%; un motor reconstruido tiene precio fijo.
A⭐) Cada producto elige su modo: **margen automático** (el precio se recalcula al aplicar una entrada) o **fijo** (solo sugiere). El margen por defecto viene de la categoría · B) margen automático para todos
R:A

**10. Listas de precios (14B).** Ej.: Público, Flotilla, Aseguradora.
A⭐) Las listas son un % sobre el precio público (Flotilla = público −15%); cada cliente tiene una asignada (Público por defecto) y se permite precio fijo por producto como excepción · B) precio capturado por producto en cada lista (12,000 × 3 = 36,000 precios) · C) cada lista con su propio margen sobre costo (Público +60%, Flotilla +35%)
R:C
¿Qué listas tienen hoy?:MENUDEO MAYOREO y deberia una que permita agregar

**11. Costo (16B, "la A está interesante").** Ej.: 10 a $50 + 10 a $60.
A⭐) Guardar los dos: **último costo** ($60) para calcular precios y **costo promedio** ($55) para la utilidad y el valor del inventario · B) solo último costo
R:B

**12. Permisos (18: "todos, el mecánico no ve precios").** Mecánico: existencia y ubicación, sin precios ni costos. Admin, Recepción y Caja: ven costos, editan el catálogo y capturan entradas.
A⭐) Ajustes y cancelación de entradas solo Admin (ahí es donde "se pierde" inventario) · B) los tres pueden todo
R:A

**13. Salida al terminar (29C).** La salida de inventario no depende de facturar ni de cobrar. La flotilla a crédito se lleva la pieza al terminar y la factura o el cobro llegan después (slices 10 y 11).
a) La orden regresa de terminada a en proceso: A⭐) las piezas se reponen (movimiento inverso) y vuelven a salir al terminar · B) no se reponen
R:A
b) Se cancela una orden terminada (la bomba ya está instalada): A⭐) se reponen todas, y si alguna no regresó físicamente se hace un ajuste · B) se pregunta pieza por pieza
R:B
c) Se agrega o cambia una partida con la orden ya terminada: A⭐) sale o se ajusta al momento · B) se bloquea la edición
R:B al menos que se vuelvva a abrir

**14. Alta rápida desde la orden (27B con 12,000 productos).** Ej.: cotizando, la pieza no existe en el catálogo.
A⭐) Botón "Nueva refacción" en la partida, con un formulario corto (nombre, marca, número de parte, unidad, precio), sin salir de la orden · B) hay que ir al catálogo
R:A

**15. Claves SAT ("como Kordata").** Propuesta: clave de producto y de unidad en cada producto; cada categoría tiene una clave por defecto que se copia al crear el producto y se puede cambiar; serán obligatorias solo para facturar (slice 11).
A⭐) Así · B) otra cosa (explica qué hace Kordata):
R:A

**16. Volumen.** Para dimensionar índices.
Órdenes por día aprox.:6
Facturas de proveedor por día aprox.:15

**17. Alcance.** Todo esto no cabe en un solo slice.
A⭐) **7a**: catálogo (refacciones, servicios, categorías, marcas, equivalencias, unidades, precios y listas) + entradas + ajustes + elegir del catálogo al cotizar. **7b**: marcas/modelos de vehículos + aplicaciones. Kits después del slice 8 · B) todo junto en el 7
R:A
