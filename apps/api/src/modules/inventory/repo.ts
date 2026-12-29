import {
  and,
  asc,
  brands,
  count,
  type DbConn,
  desc,
  eq,
  inArray,
  inventorySequences,
  isNull,
  locations,
  ne,
  or,
  partApplications,
  partCategories,
  partPrices,
  partReferences,
  partSuppliers,
  parts,
  priceLists,
  spanishOrder,
  sql,
  stockBalances,
  stockMovements,
  stockReceiptLines,
  stockReceipts,
} from '@erp/db'
import type {
  AdjustmentReason,
  BrandInput,
  CategoryInput,
  InventorySequenceKind,
  PartInput,
  PriceListInput,
  ReceiptInput,
  ReceiptLineInput,
  StockMovementType,
  StockReceiptStatus,
} from '@erp/shared'

/** Escapa los comodines de LIKE para buscar el texto tal cual. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

/**
 * Columna con su tabla ("parts"."id"). En subconsultas correlacionadas hace
 * falta: en consultas de una sola tabla Drizzle escribe solo "id", y dentro de
 * la subconsulta Postgres lo tomaría como columna de la tabla interna.
 */
const outer = (table: string, column: string) => sql.raw(`"${table}"."${column}"`)
const partIdColumn = outer('parts', 'id')

/** Minúsculas y sin acentos, igual que se guarda `search_text`. */
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Existencia de la refacción: suma de sus saldos (por ahora, un solo almacén). */
const stockExpr = sql<string>`coalesce((select sum(${stockBalances.quantity}) from ${stockBalances} where ${stockBalances.partId} = ${partIdColumn}), 0)::numeric(12,3)`

/** Columnas del renglón de refacción en listados. */
const summaryColumns = (priceListId: string) => ({
  part: parts,
  brandName: brands.name,
  categoryName: partCategories.name,
  stock: stockExpr,
  price: sql<string | null>`(select ${partPrices.price} from ${partPrices} where ${partPrices.partId} = ${partIdColumn} and ${partPrices.priceListId} = ${priceListId})`,
})

export type PartSummaryRow = {
  part: typeof parts.$inferSelect
  brandName: string | null
  categoryName: string | null
  stock: string
  price: string | null
}

type PartData = Omit<PartInput, 'references' | 'prices' | 'code'> & { code: string; partNumberKey: string | null }

export function createInventoryRepo(db: DbConn) {
  return {
    // ── Folios ────────────────────────────────────────────────────────────────

    /** Siguiente folio del tipo. El upsert bloquea la fila hasta el fin de la transacción. */
    async nextNumber(workshopId: string, kind: InventorySequenceKind) {
      const [seq] = await db
        .insert(inventorySequences)
        .values({ workshopId, kind, lastNumber: 1 })
        .onConflictDoUpdate({
          target: [inventorySequences.workshopId, inventorySequences.kind],
          set: { lastNumber: sql`${inventorySequences.lastNumber} + 1` },
        })
        .returning({ n: inventorySequences.lastNumber })
      return seq!.n
    },

    async defaultLocationId(workshopId: string) {
      const [row] = await db
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.workshopId, workshopId), eq(locations.isDefault, true)))
      if (!row) throw new Error('El taller no tiene almacén por defecto')
      return row.id
    },

    // ── Marcas y categorías ───────────────────────────────────────────────────

    listBrands(workshopId: string) {
      return db
        .select()
        .from(brands)
        .where(eq(brands.workshopId, workshopId))
        .orderBy(asc(spanishOrder(brands.name)))
    },

    async createBrand(workshopId: string, data: BrandInput) {
      const [row] = await db
        .insert(brands)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    async updateBrand(workshopId: string, id: string, data: BrandInput) {
      const [row] = await db
        .update(brands)
        .set(data)
        .where(and(eq(brands.workshopId, workshopId), eq(brands.id, id)))
        .returning()
      return row ?? null
    },

    async getBrand(workshopId: string, id: string) {
      const [row] = await db
        .select()
        .from(brands)
        .where(and(eq(brands.workshopId, workshopId), eq(brands.id, id)))
      return row ?? null
    },

    listCategories(workshopId: string) {
      return db
        .select()
        .from(partCategories)
        .where(eq(partCategories.workshopId, workshopId))
        .orderBy(asc(spanishOrder(partCategories.name)))
    },

    async getCategory(workshopId: string, id: string) {
      const [row] = await db
        .select()
        .from(partCategories)
        .where(and(eq(partCategories.workshopId, workshopId), eq(partCategories.id, id)))
      return row ?? null
    },

    async createCategory(workshopId: string, data: CategoryInput) {
      const [row] = await db
        .insert(partCategories)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    async updateCategory(workshopId: string, id: string, data: CategoryInput) {
      const [row] = await db
        .update(partCategories)
        .set(data)
        .where(and(eq(partCategories.workshopId, workshopId), eq(partCategories.id, id)))
        .returning()
      return row ?? null
    },

    // ── Listas de precios ─────────────────────────────────────────────────────

    listPriceLists(workshopId: string) {
      return db
        .select()
        .from(priceLists)
        .where(eq(priceLists.workshopId, workshopId))
        .orderBy(asc(priceLists.position), asc(spanishOrder(priceLists.name)))
    },

    async createPriceList(workshopId: string, data: PriceListInput) {
      const [row] = await db
        .insert(priceLists)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    async updatePriceList(workshopId: string, id: string, data: PriceListInput) {
      const [row] = await db
        .update(priceLists)
        .set(data)
        .where(and(eq(priceLists.workshopId, workshopId), eq(priceLists.id, id)))
        .returning()
      return row ?? null
    },

    /** Quita la marca de "por defecto" a las demás listas. */
    async clearDefaultPriceList(workshopId: string, exceptId: string | null) {
      await db
        .update(priceLists)
        .set({ isDefault: false })
        .where(
          and(eq(priceLists.workshopId, workshopId), eq(priceLists.isDefault, true), exceptId ? ne(priceLists.id, exceptId) : undefined),
        )
    },

    /** Da a todas las refacciones un precio en la lista nueva, con su margen por defecto. */
    async fillPricesForList(workshopId: string, priceListId: string, marginPercent: string) {
      await db.execute(sql`
        insert into ${partPrices} (workshop_id, part_id, price_list_id, margin_percent, price)
        select ${parts.workshopId}, ${parts.id}, ${priceListId}, ${marginPercent}::numeric,
               round(${parts.lastCost} * (100 + ${marginPercent}::numeric) / 100, 2)
        from ${parts} where ${parts.workshopId} = ${workshopId}
        on conflict do nothing`)
    },

    async partCodeExists(workshopId: string, code: string) {
      const [row] = await db
        .select({ id: parts.id })
        .from(parts)
        .where(and(eq(parts.workshopId, workshopId), eq(parts.code, code)))
      return Boolean(row)
    },

    // ── Refacciones ───────────────────────────────────────────────────────────

    async searchParts(
      workshopId: string,
      opts: {
        q?: string
        categoryId?: string
        brandId?: string
        belowMin?: boolean
        active: boolean
        priceListId: string
        /** Refacciones que le quedan al vehículo: salen primero. */
        fitIds?: string[]
        limit: number
        offset: number
      },
    ) {
      const terms = opts.q ? normalize(opts.q).split(/\s+/).filter(Boolean).slice(0, 6) : []
      const filter = and(
        eq(parts.workshopId, workshopId),
        eq(parts.active, opts.active),
        opts.categoryId ? eq(parts.categoryId, opts.categoryId) : undefined,
        opts.brandId ? eq(parts.brandId, opts.brandId) : undefined,
        opts.belowMin ? sql`${parts.minStock} is not null and ${stockExpr} < ${parts.minStock}` : undefined,
        // Cada palabra debe aparecer; el índice trigram resuelve el LIKE con comodines.
        // "15208-65f0e" también encuentra "15208 65F0E" por su llave sin separadores.
        ...terms.map((t) => {
          const key = t.replace(/[^0-9a-z]/g, '')
          const like = (v: string) => sql`${parts.searchText} like ${`%${escapeLike(v)}%`}`
          return key && key !== t ? or(like(t), like(key)) : like(t)
        }),
      )
      const exact = opts.q?.trim().toUpperCase() ?? ''
      const exactKey = exact.replace(/[^0-9A-Z]/g, '')
      const [items, [total]] = await Promise.all([
        db
          .select(summaryColumns(opts.priceListId))
          .from(parts)
          .leftJoin(brands, eq(brands.id, parts.brandId))
          .leftJoin(partCategories, eq(partCategories.id, parts.categoryId))
          .where(filter)
          .orderBy(
            ...(opts.fitIds?.length ? [desc(inArray(parts.id, opts.fitIds))] : []),
            // Coincidencia exacta de código o número de parte primero.
            ...(exact ? [desc(sql`${parts.code} = ${exact} or ${parts.partNumberKey} = ${exactKey}`)] : []),
            asc(spanishOrder(parts.name)),
            asc(parts.code),
          )
          .limit(opts.limit)
          .offset(opts.offset),
        db.select({ n: count() }).from(parts).where(filter),
      ])
      return { items: items as PartSummaryRow[], total: total?.n ?? 0 }
    },

    async getPart(workshopId: string, id: string, opts: { lock?: boolean } = {}) {
      const query = db
        .select()
        .from(parts)
        .where(and(eq(parts.workshopId, workshopId), eq(parts.id, id)))
      const [row] = opts.lock ? await query.for('update') : await query
      return row ?? null
    },

    async getPartSummaries(workshopId: string, ids: string[], priceListId: string) {
      if (ids.length === 0) return []
      const rows = await db
        .select(summaryColumns(priceListId))
        .from(parts)
        .leftJoin(brands, eq(brands.id, parts.brandId))
          .leftJoin(partCategories, eq(partCategories.id, parts.categoryId))
        .where(and(eq(parts.workshopId, workshopId), inArray(parts.id, ids)))
      return rows as PartSummaryRow[]
    },

    /**
     * Equivalentes: refacciones que comparten algún número (de parte o de
     * referencia) con esta. La marca de mayor prioridad sale primero.
     */
    async equivalents(workshopId: string, partId: string, priceListId: string) {
      const keys = sql`(select pk.part_number_key from ${parts} pk where pk.id = ${partId} and pk.part_number_key is not null
        union select rk.number_key from ${partReferences} rk where rk.part_id = ${partId})`
      const rows = await db
        .select(summaryColumns(priceListId))
        .from(parts)
        .leftJoin(brands, eq(brands.id, parts.brandId))
          .leftJoin(partCategories, eq(partCategories.id, parts.categoryId))
        .where(
          and(
            eq(parts.workshopId, workshopId),
            ne(parts.id, partId),
            or(
              sql`${parts.partNumberKey} in ${keys}`,
              sql`exists (select 1 from ${partReferences} r where r.part_id = ${partIdColumn} and r.number_key in ${keys})`,
            ),
          ),
        )
        .orderBy(desc(sql`coalesce(${brands.priority}, 0)`), desc(parts.active), asc(spanishOrder(parts.name)))
        .limit(100)
      return rows as PartSummaryRow[]
    },

    async insertPart(workshopId: string, data: PartData) {
      const [row] = await db
        .insert(parts)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    async updatePart(workshopId: string, id: string, data: PartData) {
      const [row] = await db
        .update(parts)
        .set(data)
        .where(and(eq(parts.workshopId, workshopId), eq(parts.id, id)))
        .returning()
      return row ?? null
    },

    /** Claves del SAT de cada refacción; sin clave propia, la de su categoría. */
    async satKeys(workshopId: string, ids: string[]) {
      if (ids.length === 0) return []
      return db
        .select({
          id: parts.id,
          productKey: sql<string | null>`coalesce(${parts.satProductKey}, ${partCategories.satProductKey})`,
          unitKey: parts.satUnitKey,
          unit: parts.unit,
        })
        .from(parts)
        .leftJoin(partCategories, eq(partCategories.id, parts.categoryId))
        .where(and(eq(parts.workshopId, workshopId), inArray(parts.id, ids)))
    },

    /** Guarda la clave del SAT solo si la refacción no tenía. */
    async learnSatKey(workshopId: string, id: string, satProductKey: string) {
      await db
        .update(parts)
        .set({ satProductKey })
        .where(and(eq(parts.workshopId, workshopId), eq(parts.id, id), isNull(parts.satProductKey)))
    },

    listReferences(workshopId: string, partId: string) {
      return db
        .select()
        .from(partReferences)
        .where(and(eq(partReferences.workshopId, workshopId), eq(partReferences.partId, partId)))
        .orderBy(asc(partReferences.kind), asc(partReferences.number))
    },

    async replaceReferences(
      workshopId: string,
      partId: string,
      refs: { kind: 'oe' | 'alt'; brandName: string | null; number: string; numberKey: string }[],
    ) {
      await db.delete(partReferences).where(and(eq(partReferences.workshopId, workshopId), eq(partReferences.partId, partId)))
      if (refs.length > 0) {
        await db.insert(partReferences).values(refs.map((r) => ({ ...r, workshopId, partId })))
      }
    },

    listPrices(workshopId: string, partId: string) {
      return db
        .select({ price: partPrices, listName: priceLists.name, listPosition: priceLists.position })
        .from(partPrices)
        .innerJoin(priceLists, eq(priceLists.id, partPrices.priceListId))
        .where(and(eq(partPrices.workshopId, workshopId), eq(partPrices.partId, partId)))
        .orderBy(asc(priceLists.position), asc(priceLists.name))
    },

    async upsertPrices(
      workshopId: string,
      partId: string,
      prices: { priceListId: string; marginPercent: string | null; price: string }[],
    ) {
      if (prices.length === 0) return
      await db
        .insert(partPrices)
        .values(prices.map((p) => ({ ...p, workshopId, partId })))
        .onConflictDoUpdate({
          target: [partPrices.partId, partPrices.priceListId],
          set: { marginPercent: sql`excluded.margin_percent`, price: sql`excluded.price` },
        })
    },

    /**
     * Cambia el último costo y recalcula los precios con margen:
     * precio = costo × (1 + margen/100), redondeado al centavo.
     */
    async setLastCost(workshopId: string, partId: string, lastCost: string) {
      await db
        .update(parts)
        .set({ lastCost })
        .where(and(eq(parts.workshopId, workshopId), eq(parts.id, partId)))
      await db
        .update(partPrices)
        .set({ price: sql`round(${lastCost}::numeric * (100 + ${partPrices.marginPercent}) / 100, 2)` })
        .where(and(eq(partPrices.partId, partId), sql`${partPrices.marginPercent} is not null`))
    },

    /**
     * Recalcula `search_text`: código, nombre, marca, categoría, números de parte
     * y de referencia, en minúsculas y sin acentos.
     */
    async refreshSearchText(workshopId: string, where: { partId: string } | { brandId: string } | { categoryId: string }) {
      const target =
        'partId' in where
          ? eq(parts.id, where.partId)
          : 'brandId' in where
            ? eq(parts.brandId, where.brandId)
            : eq(parts.categoryId, where.categoryId)
      await db
        .update(parts)
        .set({
          searchText: sql`lower(unaccent(concat_ws(' ',
            ${parts.code}, ${parts.name}, ${parts.partNumber}, ${parts.partNumberKey}, ${parts.barcode},
            (select b.name from ${brands} b where b.id = ${outer('parts', 'brand_id')}),
            (select c.name from ${partCategories} c where c.id = ${outer('parts', 'category_id')}),
            (select string_agg(concat_ws(' ', r.brand_name, r.number, r.number_key), ' ') from ${partReferences} r where r.part_id = ${partIdColumn})
          )))`,
        })
        .where(and(eq(parts.workshopId, workshopId), target))
    },

    // ── Equivalencias ────────────────────────────────────────────────────────

    /** Refacciones que tienen ese número como número de parte o de referencia. */
    async partIdsWithKey(workshopId: string, key: string) {
      const rows = await db
        .select({ id: parts.id })
        .from(parts)
        .where(
          and(
            eq(parts.workshopId, workshopId),
            or(
              eq(parts.partNumberKey, key),
              sql`exists (select 1 from ${partReferences} r where r.part_id = ${partIdColumn} and r.number_key = ${key})`,
            ),
          ),
        )
      return rows.map((r) => r.id)
    },

    /** Refacciones por código exacto o número de parte (para importar). */
    async findByCodeOrNumber(workshopId: string, text: string) {
      const code = text.trim().toUpperCase()
      const key = code.replace(/[^0-9A-Z]/g, '')
      return db
        .select({ id: parts.id, code: parts.code })
        .from(parts)
        .where(and(eq(parts.workshopId, workshopId), or(eq(parts.code, code), key ? eq(parts.partNumberKey, key) : undefined)))
        .limit(3)
    },

    async addReference(
      workshopId: string,
      partId: string,
      ref: { kind: 'oe' | 'alt'; brandName: string | null; number: string; numberKey: string },
    ) {
      await db.insert(partReferences).values({ ...ref, workshopId, partId }).onConflictDoNothing()
    },

    /** Quita de cada refacción las referencias que la ligan con la otra. */
    async removeSharedReferences(workshopId: string, aId: string, bId: string) {
      const keysOf = (id: string) =>
        sql`(select pk.part_number_key from ${parts} pk where pk.id = ${id} and pk.part_number_key is not null)`
      await db
        .delete(partReferences)
        .where(
          and(
            eq(partReferences.workshopId, workshopId),
            or(
              and(eq(partReferences.partId, bId), sql`${partReferences.numberKey} in ${keysOf(aId)}`),
              and(eq(partReferences.partId, aId), sql`${partReferences.numberKey} in ${keysOf(bId)}`),
            ),
          ),
        )
    },

    // ── Aplicaciones ─────────────────────────────────────────────────────────

    async addApplication(
      workshopId: string,
      partId: string,
      app: { modelId: string; yearFrom: number | null; yearTo: number | null; note: string | null },
    ) {
      const [row] = await db
        .insert(partApplications)
        .values({ ...app, workshopId, partId })
        .returning()
      return row!
    },

    async deleteApplication(workshopId: string, partId: string, id: string) {
      const [row] = await db
        .delete(partApplications)
        .where(and(eq(partApplications.workshopId, workshopId), eq(partApplications.partId, partId), eq(partApplications.id, id)))
        .returning()
      return row ?? null
    },

    listApplications(workshopId: string, partId: string) {
      return db
        .select()
        .from(partApplications)
        .where(and(eq(partApplications.workshopId, workshopId), eq(partApplications.partId, partId)))
        .orderBy(asc(partApplications.createdAt))
    },

    async replaceApplications(
      workshopId: string,
      partId: string,
      apps: { modelId: string; yearFrom: number | null; yearTo: number | null; note: string | null }[],
    ) {
      await db.delete(partApplications).where(and(eq(partApplications.workshopId, workshopId), eq(partApplications.partId, partId)))
      if (apps.length > 0) await db.insert(partApplications).values(apps.map((a) => ({ ...a, workshopId, partId })))
    },

    /** Refacciones capturadas para el modelo cuyo rango de años incluye `year` (sin año: todas las del modelo). */
    applicationsFor(workshopId: string, modelId: string, year: number | null) {
      return db
        .select({ partId: partApplications.partId, note: partApplications.note })
        .from(partApplications)
        .where(
          and(
            eq(partApplications.workshopId, workshopId),
            eq(partApplications.modelId, modelId),
            year === null
              ? undefined
              : sql`(${partApplications.yearFrom} is null or ${partApplications.yearFrom} <= ${year})
                and (${partApplications.yearTo} is null or ${partApplications.yearTo} >= ${year})`,
          ),
        )
    },

    // ── Existencias ───────────────────────────────────────────────────────────

    /**
     * Registra un movimiento en el libro y actualiza el saldo en la misma
     * operación. El upsert suma de forma atómica: dos movimientos simultáneos
     * no se pisan.
     */
    async recordMovement(
      workshopId: string,
      m: {
        partId: string
        locationId: string
        type: StockMovementType
        quantity: string
        unitCost: string
        receiptId?: string | null
        orderId?: string | null
        orderItemId?: string | null
        creditNoteId?: string | null
        reason?: AdjustmentReason | null
        note?: string | null
        createdById: string
      },
    ) {
      await db.insert(stockMovements).values({ ...m, workshopId })
      await db
        .insert(stockBalances)
        .values({ workshopId, partId: m.partId, locationId: m.locationId, quantity: m.quantity })
        .onConflictDoUpdate({
          target: [stockBalances.partId, stockBalances.locationId],
          set: { quantity: sql`${stockBalances.quantity} + excluded.quantity`, updatedAt: sql`now()` },
        })
    },

    async getStock(workshopId: string, partId: string) {
      const [row] = await db
        .select({ n: sql<string>`coalesce(sum(${stockBalances.quantity}), 0)::numeric(12,3)` })
        .from(stockBalances)
        .where(and(eq(stockBalances.workshopId, workshopId), eq(stockBalances.partId, partId)))
      return row!.n
    },

    /** Existencia de varias refacciones, con su código y unidad. */
    stockOf(workshopId: string, partIds: string[]) {
      if (partIds.length === 0) return Promise.resolve([])
      return db
        .select({
          id: parts.id,
          code: parts.code,
          name: parts.name,
          partNumber: parts.partNumber,
          brandName: brands.name,
          unit: parts.unit,
          lastCost: parts.lastCost,
          stock: stockExpr,
        })
        .from(parts)
        .leftJoin(brands, eq(brands.id, parts.brandId))
        .where(and(eq(parts.workshopId, workshopId), inArray(parts.id, partIds)))
    },

    /**
     * Lo que ha salido del almacén por cada partida de la orden (salidas menos
     * devoluciones) y su costo promedio de salida, para devolver al mismo costo.
     */
    issuedForOrder(workshopId: string, orderId: string) {
      const out = sql`${stockMovements.type} = 'order_out'`
      return db
        .select({
          orderItemId: sql<string>`${stockMovements.orderItemId}`,
          partId: stockMovements.partId,
          issued: sql<string>`(-sum(${stockMovements.quantity}))::numeric(12,3)`,
          unitCost: sql<string>`coalesce(round(sum(${stockMovements.quantity} * ${stockMovements.unitCost}) filter (where ${out}) / nullif(sum(${stockMovements.quantity}) filter (where ${out}), 0), 4), 0)::numeric(12,4)`,
        })
        .from(stockMovements)
        .where(
          and(
            eq(stockMovements.workshopId, workshopId),
            eq(stockMovements.orderId, orderId),
            inArray(stockMovements.type, ['order_out', 'order_return']),
          ),
        )
        .groupBy(stockMovements.orderItemId, stockMovements.partId)
    },

    // ── Devoluciones al proveedor ─────────────────────────────────────────────

    /**
     * Refacciones de las entradas (con su proveedor, estado y almacén): cuánto
     * entró de cada una y a qué costo promedio.
     */
    receivedByReceipt(workshopId: string, receiptIds: string[]) {
      if (receiptIds.length === 0) return Promise.resolve([])
      return db
        .select({
          receiptId: stockReceiptLines.receiptId,
          receiptNumber: stockReceipts.number,
          supplierId: stockReceipts.supplierId,
          status: stockReceipts.status,
          locationId: stockReceipts.locationId,
          partId: parts.id,
          code: parts.code,
          name: parts.name,
          partNumber: parts.partNumber,
          received: sql<string>`sum(${stockReceiptLines.quantity})::numeric(12,3)`,
          unitCost: sql<string>`round(sum(${stockReceiptLines.quantity} * ${stockReceiptLines.unitCost}) / sum(${stockReceiptLines.quantity}), 4)::numeric(12,4)`,
          position: sql<number>`min(${stockReceiptLines.position})`,
        })
        .from(stockReceiptLines)
        .innerJoin(stockReceipts, eq(stockReceipts.id, stockReceiptLines.receiptId))
        .innerJoin(parts, eq(parts.id, stockReceiptLines.partId))
        .where(and(eq(stockReceiptLines.workshopId, workshopId), inArray(stockReceiptLines.receiptId, receiptIds)))
        .groupBy(stockReceiptLines.receiptId, stockReceipts.id, parts.id)
        .orderBy(asc(stockReceipts.number), sql`min(${stockReceiptLines.position})`)
    },

    /** Lo devuelto al proveedor (neto, positivo) por entrada y refacción; de unas entradas o de una nota. */
    returnedToSupplier(workshopId: string, by: { receiptIds: string[] } | { creditNoteId: string }) {
      if ('receiptIds' in by && by.receiptIds.length === 0) return Promise.resolve([])
      return db
        .select({
          receiptId: sql<string>`${stockMovements.receiptId}`,
          partId: stockMovements.partId,
          locationId: stockMovements.locationId,
          returned: sql<string>`(-sum(${stockMovements.quantity}))::numeric(12,3)`,
          unitCost: sql<string>`max(${stockMovements.unitCost})::numeric(12,4)`,
        })
        .from(stockMovements)
        .where(
          and(
            eq(stockMovements.workshopId, workshopId),
            inArray(stockMovements.type, ['supplier_return', 'supplier_return_cancel']),
            'receiptIds' in by ? inArray(stockMovements.receiptId, by.receiptIds) : eq(stockMovements.creditNoteId, by.creditNoteId),
          ),
        )
        .groupBy(stockMovements.receiptId, stockMovements.partId, stockMovements.locationId)
    },

    /** Movimientos del más reciente al más antiguo, con la existencia después de cada uno. */
    async listMovements(workshopId: string, partId: string, { limit, offset }: { limit: number; offset: number }) {
      const filter = and(eq(stockMovements.workshopId, workshopId), eq(stockMovements.partId, partId))
      const [items, [total]] = await Promise.all([
        db
          .select({
            movement: stockMovements,
            // La ventana se calcula sobre todos los movimientos de la refacción, antes del LIMIT.
            balance: sql<string>`(sum(${stockMovements.quantity}) over (order by ${stockMovements.createdAt}, ${stockMovements.id}))::numeric(12,3)`,
            receiptNumber: stockReceipts.number,
          })
          .from(stockMovements)
          .leftJoin(stockReceipts, eq(stockReceipts.id, stockMovements.receiptId))
          .where(filter)
          .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
          .limit(limit)
          .offset(offset),
        db.select({ n: count() }).from(stockMovements).where(filter),
      ])
      return { items, total: total?.n ?? 0 }
    },

    /** Suma del libro por refacción (para verificar que `stock_balances` cuadra). */
    async ledgerTotals(workshopId: string) {
      return db
        .select({ partId: stockMovements.partId, total: sql<string>`sum(${stockMovements.quantity})::numeric(12,3)` })
        .from(stockMovements)
        .where(eq(stockMovements.workshopId, workshopId))
        .groupBy(stockMovements.partId)
    },

    // ── Entradas ──────────────────────────────────────────────────────────────

    async searchReceipts(
      workshopId: string,
      opts: {
        q?: string
        number: number | null
        /** Proveedores cuyo nombre coincide con `q`. */
        matchSupplierIds: string[]
        supplierId?: string
        status?: StockReceiptStatus
        limit: number
        offset: number
      },
    ) {
      const pattern = opts.q ? `%${escapeLike(opts.q)}%` : null
      const filter = and(
        eq(stockReceipts.workshopId, workshopId),
        opts.status ? eq(stockReceipts.status, opts.status) : undefined,
        opts.supplierId ? eq(stockReceipts.supplierId, opts.supplierId) : undefined,
        pattern
          ? or(
              opts.number !== null ? eq(stockReceipts.number, opts.number) : undefined,
              opts.matchSupplierIds.length ? inArray(stockReceipts.supplierId, opts.matchSupplierIds) : undefined,
              sql`${stockReceipts.supplierInvoice} ilike ${pattern}`,
            )
          : undefined,
      )
      const [items, [total]] = await Promise.all([
        db
          .select({ receipt: stockReceipts, ...receiptTotals })
          .from(stockReceipts)
          .where(filter)
          .orderBy(desc(stockReceipts.number))
          .limit(opts.limit)
          .offset(opts.offset),
        db.select({ n: count() }).from(stockReceipts).where(filter),
      ])
      return { items, total: total?.n ?? 0 }
    },

    async getReceipt(workshopId: string, id: string, opts: { lock?: boolean } = {}) {
      const query = db
        .select({ receipt: stockReceipts, ...receiptTotals })
        .from(stockReceipts)
        .where(and(eq(stockReceipts.workshopId, workshopId), eq(stockReceipts.id, id)))
      const [row] = opts.lock ? await query.for('update', { of: stockReceipts }) : await query
      return row ?? null
    },

    listReceiptLines(workshopId: string, receiptId: string) {
      return db
        .select({ line: stockReceiptLines, part: parts, brandName: brands.name })
        .from(stockReceiptLines)
        .innerJoin(parts, eq(parts.id, stockReceiptLines.partId))
        .leftJoin(brands, eq(brands.id, parts.brandId))
          .leftJoin(partCategories, eq(partCategories.id, parts.categoryId))
        .where(and(eq(stockReceiptLines.workshopId, workshopId), eq(stockReceiptLines.receiptId, receiptId)))
        .orderBy(asc(stockReceiptLines.position))
    },

    async insertReceipt(
      workshopId: string,
      data: Omit<ReceiptInput, 'lines'> & { number: number; locationId: string; createdById: string },
    ) {
      const [row] = await db
        .insert(stockReceipts)
        .values({ ...data, workshopId, status: 'draft' })
        .returning()
      return row!
    },

    async updateReceiptHeader(workshopId: string, id: string, data: Omit<ReceiptInput, 'lines'>) {
      await db
        .update(stockReceipts)
        .set(data)
        .where(and(eq(stockReceipts.workshopId, workshopId), eq(stockReceipts.id, id)))
    },

    async replaceReceiptLines(workshopId: string, receiptId: string, lines: ReceiptLineInput[]) {
      await db
        .delete(stockReceiptLines)
        .where(and(eq(stockReceiptLines.workshopId, workshopId), eq(stockReceiptLines.receiptId, receiptId)))
      if (lines.length > 0) {
        await db
          .insert(stockReceiptLines)
          .values(lines.map(({ partId, quantity, unitCost }, i) => ({ partId, quantity, unitCost, workshopId, receiptId, position: i + 1 })))
      }
    },

    /** Entrada vigente (no cancelada) con ese folio fiscal. */
    async receiptByCfdiUuid(workshopId: string, uuid: string, excludeId?: string) {
      const [row] = await db
        .select({ id: stockReceipts.id, number: stockReceipts.number })
        .from(stockReceipts)
        .where(
          and(
            eq(stockReceipts.workshopId, workshopId),
            eq(stockReceipts.cfdiUuid, uuid),
            ne(stockReceipts.status, 'cancelled'),
            excludeId ? ne(stockReceipts.id, excludeId) : undefined,
          ),
        )
      return row ?? null
    },

    receiptNumbers(workshopId: string, ids: string[]) {
      if (ids.length === 0) return Promise.resolve([])
      return db
        .select({ id: stockReceipts.id, number: stockReceipts.number })
        .from(stockReceipts)
        .where(and(eq(stockReceipts.workshopId, workshopId), inArray(stockReceipts.id, ids)))
    },

    /** Entradas vigentes (no canceladas) con esos folios fiscales. */
    receiptsByCfdiUuids(workshopId: string, uuids: string[]) {
      if (uuids.length === 0) return Promise.resolve([])
      return db
        .select({ id: stockReceipts.id, number: stockReceipts.number, supplierId: stockReceipts.supplierId, status: stockReceipts.status })
        .from(stockReceipts)
        .where(and(eq(stockReceipts.workshopId, workshopId), inArray(stockReceipts.cfdiUuid, uuids), ne(stockReceipts.status, 'cancelled')))
    },

    /** Entradas a crédito aplicadas (facturas por pagar), con su subtotal. */
    creditReceipts(workshopId: string, opts: { supplierId?: string; ids?: string[] }) {
      if (opts.ids && opts.ids.length === 0) return Promise.resolve([])
      return db
        .select({ receipt: stockReceipts, ...receiptTotals })
        .from(stockReceipts)
        .where(
          and(
            eq(stockReceipts.workshopId, workshopId),
            eq(stockReceipts.status, 'applied'),
            eq(stockReceipts.paymentTerms, 'credit'),
            opts.supplierId ? eq(stockReceipts.supplierId, opts.supplierId) : undefined,
            opts.ids ? inArray(stockReceipts.id, opts.ids) : undefined,
          ),
        )
        .orderBy(asc(stockReceipts.dueOn), asc(stockReceipts.number))
    },

    // ── Proveedores de cada refacción ───────────────────────────────────────

    /** Proveedores de varias refacciones: primero el preferido y luego el de la compra más reciente. */
    suppliersOfParts(workshopId: string, partIds: string[]) {
      if (partIds.length === 0) return Promise.resolve([])
      return db
        .select({ partId: partSuppliers.partId, supplierId: partSuppliers.supplierId })
        .from(partSuppliers)
        .where(and(eq(partSuppliers.workshopId, workshopId), inArray(partSuppliers.partId, partIds)))
        .orderBy(desc(partSuppliers.preferred), sql`${partSuppliers.lastReceivedOn} desc nulls last`)
    },

    listPartSuppliers(workshopId: string, partId: string) {
      return db
        .select()
        .from(partSuppliers)
        .where(and(eq(partSuppliers.workshopId, workshopId), eq(partSuppliers.partId, partId)))
    },

    /** Por clave del proveedor (para reconocer los renglones de su factura). */
    partsBySupplierCode(workshopId: string, supplierId: string, codes: string[]) {
      if (codes.length === 0) return Promise.resolve([])
      return db
        .select({ partId: partSuppliers.partId, supplierCode: sql<string>`${partSuppliers.supplierCode}` })
        .from(partSuppliers)
        .where(
          and(
            eq(partSuppliers.workshopId, workshopId),
            eq(partSuppliers.supplierId, supplierId),
            inArray(sql`upper(${partSuppliers.supplierCode})`, codes.map((c) => c.toUpperCase())),
          ),
        )
    },

    async upsertPartSupplier(
      workshopId: string,
      partId: string,
      data: { supplierId: string; supplierCode?: string | null; preferred?: boolean },
    ) {
      if (data.preferred) {
        await db
          .update(partSuppliers)
          .set({ preferred: false })
          .where(and(eq(partSuppliers.partId, partId), eq(partSuppliers.preferred, true), ne(partSuppliers.supplierId, data.supplierId)))
      }
      const set = {
        ...(data.supplierCode !== undefined ? { supplierCode: data.supplierCode } : {}),
        ...(data.preferred !== undefined ? { preferred: data.preferred } : {}),
      }
      await db
        .insert(partSuppliers)
        .values({ workshopId, partId, supplierId: data.supplierId, supplierCode: data.supplierCode ?? null, preferred: data.preferred ?? false })
        .onConflictDoUpdate({ target: [partSuppliers.partId, partSuppliers.supplierId], set: Object.keys(set).length ? set : { supplierId: data.supplierId } })
    },

    async deletePartSupplier(workshopId: string, partId: string, supplierId: string) {
      const rows = await db
        .delete(partSuppliers)
        .where(and(eq(partSuppliers.workshopId, workshopId), eq(partSuppliers.partId, partId), eq(partSuppliers.supplierId, supplierId)))
        .returning()
      return rows.length > 0
    },

    /**
     * Recalcula el último costo y fecha de compra de la refacción con ese
     * proveedor a partir de sus entradas aplicadas (al aplicar o cancelar una).
     */
    async refreshPartSupplier(workshopId: string, partId: string, supplierId: string) {
      const [last] = await db
        .select({ unitCost: stockReceiptLines.unitCost, receivedOn: stockReceipts.receivedOn })
        .from(stockReceiptLines)
        .innerJoin(stockReceipts, eq(stockReceipts.id, stockReceiptLines.receiptId))
        .where(
          and(
            eq(stockReceiptLines.workshopId, workshopId),
            eq(stockReceiptLines.partId, partId),
            eq(stockReceipts.supplierId, supplierId),
            eq(stockReceipts.status, 'applied'),
          ),
        )
        .orderBy(desc(stockReceipts.receivedOn), desc(stockReceipts.number), desc(stockReceiptLines.position))
        .limit(1)
      const values = { lastCost: last?.unitCost ?? null, lastReceivedOn: last?.receivedOn ?? null }
      await db
        .insert(partSuppliers)
        .values({ workshopId, partId, supplierId, ...values })
        .onConflictDoUpdate({ target: [partSuppliers.partId, partSuppliers.supplierId], set: values })
    },

    async deleteReceipt(workshopId: string, id: string) {
      await db.delete(stockReceipts).where(and(eq(stockReceipts.workshopId, workshopId), eq(stockReceipts.id, id)))
    },

    async setReceiptStatus(
      workshopId: string,
      id: string,
      data:
        | { status: 'applied'; appliedById: string; appliedAt: Date }
        | { status: 'cancelled'; cancelledById: string; cancelledAt: Date; cancelReason: string },
    ) {
      await db
        .update(stockReceipts)
        .set(data)
        .where(and(eq(stockReceipts.workshopId, workshopId), eq(stockReceipts.id, id)))
    },
  }
}

/** Número de renglones y total (sin IVA) de la entrada. */
const receiptTotals = {
  lineCount: sql<number>`(select count(*)::int from ${stockReceiptLines} l where l.receipt_id = ${outer('stock_receipts', 'id')})`,
  total: sql<string>`(select coalesce(sum(round(l.quantity * l.unit_cost, 2)), 0)::numeric(14,2) from ${stockReceiptLines} l where l.receipt_id = ${outer('stock_receipts', 'id')})`,
}

export type InventoryRepo = ReturnType<typeof createInventoryRepo>
