# Slice 7: hoja de respuestas

Escribe la letra en `R:` (⭐ = recomendada). Si dejas `R:` vacía, tomo la ⭐. Para comentar, escribe en la misma línea: `R: B, pero…`

## 1. Catálogo

**1. ¿Hay servicios en el catálogo?** Ej.: "Alineación $450" guardada igual que "Filtro GP-123 $150".
A) solo refacciones · B⭐) una tabla `products` con `kind` part/service; solo las part llevan inventario · C) tablas separadas
R: A, deberia ser que servicios tenga una categoria aparte, porque igual pienso que cuando hagamos la conexion con PAC pide que identifiquemos con clave fiscal cada producto o servicio son diferentes claves fiscales

**2. Precio de los servicios.** Ej.: "Alineación $450 fijo" contra "Clutch 4 h × tarifa".
A) solo fijo · B⭐) fijo u horas × tarifa, como las partidas
R: B

**3. Kits.** Ej.: "Afinación mayor" = 4 bujías + 2 filtros + 2 h.
A⭐) ahora no · B) se convierten en partidas sueltas al agregarlos · C) una sola línea con su detalle
R: B pero es que cada carro lleva un filtro diferente que cuesta diferente etc etc

**4. Consumibles.** Ej.: tambo de 208 L de aceite; se cobran 4.5 L. Los trapos no se cobran.
A⭐) son refacciones normales; lo que no se cobra sale como "uso interno" · B) no se controlan
R: B

## 2. Identificación

**5. Códigos.** Ej.: interno `FIL-0042`, marca Gonher, parte `GP-123`, barras `750123…`
A⭐) interno obligatorio y único (sugerido); los demás opcionales · B) el número de parte es el código · C) solo nombre
R: es que actualmente en el sistema buscamos gp-153 y ahi lo jalo lo malo es que actualmente, nuestra base de datos esta muy sucia porque todos los erps piensan que solo se maneja una sola marca pero es un taller multimarcas entonces a veces ponemos original a veces oem y todos tienen diferentes numeros de partes y diferentes precios y costos pero seria muy bueno tambien saber a con que coches son compatibles

**6. ¿Usan lector de código de barras?**
A) sí · B) no
R: no pero si tenemos

**7. La misma pieza en otra marca.** Ej.: filtro Tsuru Gonher a $45 y Fram a $70.
A⭐) una refacción por marca · B) una sola "Filtro Tsuru"
R: A, pero lo que explicaba en la pregunta 5 estaria muy bien que visualmente apareciera uno como principal y todas sus equivalencias y con que modelos son compatibles

**8. Aplicaciones.** Ej.: "GP-123: Tsuru 92–17, Sentra 00–06"; buscas "Tsuru" y aparece.
A) no se guardan · B⭐) texto libre que entra en la búsqueda · C) tabla marca/modelo/años
R:C

**9. Categorías.** Ej.: Filtros, Frenos, Suspensión.
A⭐) lista plana opcional · B) jerárquica · C) ninguna
R:A

**10. Ubicación física.** Ej.: "Anaquel 3-B".
A⭐) texto opcional · B) no hace falta
R: A

## 3. Unidades

**11. Unidades.** Ej.: pieza, juego, litro, metro, kilo.
A⭐) lista fija; cantidades con 3 decimales (4.5 L) · B) solo piezas enteras
R:A

**12. Comprar en una unidad y vender en otra.** Ej.: compras una caja de 10 bujías y vendes por pieza.
A⭐) una sola unidad; la entrada se captura como "10 piezas" · B) factores de conversión
R:B

## 4. Precios

**13. Precio de venta.** Ej.: la balata cuesta $400.
A) fijo, no cambia solo · B) costo + margen % automático · C⭐) fijo, y el margen solo sugiere un precio nuevo cuando sube el costo
R:C y B

**14. Listas de precios.** Ej.: $650 al público, $560 a flotillas.
A⭐) un solo precio · B) varias listas, una asignada a cada cliente
R: B

**15. IVA en el catálogo.** Ej.: guardas $500 y se cotiza $500 + IVA.
A⭐) sin IVA · B) con IVA
R:A

## 5. Costo

**16. Método de costo.** Ej.: 10 a $50 + 10 a $60; vendes 1.
A⭐) promedio ponderado ($55) · B) último costo ($60) · C) PEPS ($50, necesita lotes)
R:B y la A esta interesante

**17. Costo de la factura.** Ej.: $1,160 por 10 piezas son $100 c/u sin IVA.
A⭐) se guarda sin IVA, con una casilla "incluye IVA" · B) se guarda con IVA
R:A

**18. Permisos.** Corrige la tabla (✅/❌). ¿Quién recibe la mercancía?

| | Admin | Recepción | Caja | Mecánico |
|---|---|---|---|---|
| Ver existencia | ✅ | ✅ | ✅ | ✅ |x
| Ver precio de venta | ✅ | ✅ | ✅ | ❌ |
| Ver costo/utilidad | ✅ | ❌ | ❌ | ❌ |
| Alta/edición del catálogo | ✅ | ✅ | ❌ | ❌ |
| Capturar entradas | ✅ | ? | ? | ❌ |
| Ajustes y cancelaciones | ✅ | ❌ | ❌ | ❌ |

R:todos el unico que no puede ver precios es mecanico pero si existencias

## 6. Existencias

**19. Almacenes.** Ej.: el taller + una camioneta de servicio.
A) uno, sin columna · B⭐) uno en pantalla, pero con `location_id` en la tabla · C) varios + traspasos
R:B

**20. ¿Existencia negativa?** Ej.: el sistema dice 0, pero hay un filtro en el anaquel.
A) se bloquea · B⭐) se permite con advertencia y queda marcada
R:B

**21. Motivo del ajuste.** Ej.: se dañó, se perdió, diferencia de conteo, error de captura.
A⭐) lista fija + nota · B) texto libre
R:A

**22. Entrada.** Ej.: factura A-1234 de El Pistón con 8 renglones.
A⭐) documento `EN-000045` con encabezado y líneas · B) movimientos sueltos
R:A

**23. Proveedor.**
A⭐) tabla `suppliers` mínima desde ya · B) texto libre hasta el slice 9
R:B

**24. Corregir una entrada.** Ej.: capturaste 100 en vez de 10.
A⭐) borrador → aplicada → cancelada (movimientos inversos, solo Admin) · B) se aplica al guardar y se corrige con un ajuste · C) editable siempre
R:A

**25. Conteo físico.** Ej.: el sistema dice 10 y hay 8.
A⭐) ajuste por refacción; conteo masivo después · B) conteo masivo ya
R:A

**26. Mínimos.** Ej.: con menos de 5 filtros, aparece en "por surtir".
A⭐) mínimo opcional + filtro "bajo mínimo" · B) mínimo y máximo · C) nada
R:A

## 7. Órdenes (slice 8; afecta el modelo de hoy)

**27. ¿Partidas en texto libre?** Ej.: una pieza rara comprada enfrente para un solo auto.
A⭐) sí; catálogo o libre, y la libre no toca el inventario · B) todo tiene que estar en el catálogo
R:B

**28. ¿Elegir del catálogo al cotizar desde el slice 7?** Ej.: escribes "GP-1" y se llenan la descripción y el precio.
A⭐) sí, sin descontar existencia · B) hasta el slice 8
R:A

**29. ¿Cuándo se descuenta la existencia?** Ej.: lunes cotizas, martes se aprueba, miércoles se instala, viernes se entrega.
A) al aprobar · B⭐) al surtirla al mecánico · C) al terminar o entregar
R:C aunque aqui hay un problema porque como sabrias que ya se surtio al mecanico y por ejemplo a veces trabajamos con flotillas entonces se utiliza la pieza y se entrega pero no se factura hasta despues porque hay credito

**30. ¿Apartar existencia?** Ej.: hay 4 y una orden aprobada necesita 4: "0 disponibles".
A⭐) sí, calculado · B) no
R: A

**31. Pieza pedida para una orden.** Ej.: bomba de agua para el Jetta de Juan.
A⭐) si está en el catálogo pasa por inventario; si es libre, costo opcional en la partida · B) siempre por inventario
R: B

## 8. Fiscal y datos

**32. Claves SAT.** Ej.: ClaveProdServ, ClaveUnidad `H87`/`LTR`/`E48`.
A⭐) columnas opcionales desde ya · B) hasta el slice 11
R: como lo hacen actualmente los sistemas como kordata

**33. Números de serie y garantías.** Ej.: batería serie X12345 con garantía de 24 meses.
A⭐) no por ahora · B) sí
R:A

**34. Carga inicial.** ¿Tienes un Excel? ¿Cuántas refacciones? ¿Cuántos movimientos al día?
A) importar CSV en el slice 7 · B) captura a mano · C) importar después
R:C
Refacciones aprox.: mas de 12000 productos
Movimientos/día aprox.:

## Lo que hago sin preguntar (tacha lo que no quieras)

- Módulo `inventory` dueño de todo lo anterior; `orders` usa su servicio.
- `stock_movements` de solo inserciones (cantidad ±, costo del momento, documento de origen).
- `stock_balances` (existencia + costo promedio por refacción y almacén) actualizada en la misma transacción y recalculable desde el libro.
- Cantidades `numeric(12,3)`, precios `numeric(12,2)`, costo promedio `numeric(14,4)`.
- Refacciones con movimientos: inactivar, no borrar. Cambios de precio y costo al `audit_log`.
- Solo MXN.
