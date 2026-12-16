import { and, asc, count, type DbConn, desc, eq, expenseLines, expenses, expenseSequences, ilike, inArray, isNull, or, sql } from '@erp/db'
import type { ExpenseCategory, PaymentTerms } from '@erp/shared'

export type ExpenseData = {
  supplierId: string
  spentOn: string
  category: ExpenseCategory
  supplierInvoice: string | null
  paymentTerms: PaymentTerms
  dueOn: string | null
  subtotal: string
  tax: string
  total: string
  cfdiUuid: string | null
  notes: string | null
  lines: { description: string; amount: string }[]
}

export type ExpenseFilters = { month?: string; category?: ExpenseCategory; supplierId?: string; q?: string; number?: number | null }

export function createExpensesRepo(db: DbConn) {
  function where(workshopId: string, f: ExpenseFilters) {
    const conds = [eq(expenses.workshopId, workshopId)]
    if (f.month) conds.push(sql`to_char(${expenses.spentOn}, 'YYYY-MM') = ${f.month}`)
    if (f.category) conds.push(eq(expenses.category, f.category))
    if (f.supplierId) conds.push(eq(expenses.supplierId, f.supplierId))
    if (f.q) {
      const like = `%${f.q}%`
      const text = or(
        ilike(expenses.supplierInvoice, like),
        sql`exists (select 1 from ${expenseLines} where ${expenseLines.expenseId} = ${expenses.id} and ${expenseLines.description} ilike ${like})`,
        f.number ? eq(expenses.number, f.number) : undefined,
      )
      if (text) conds.push(text)
    }
    return and(...conds)
  }

  async function insertLines(workshopId: string, expenseId: string, lines: ExpenseData['lines']) {
    await db.insert(expenseLines).values(lines.map((l, position) => ({ ...l, workshopId, expenseId, position })))
  }

  return {
    async nextNumber(workshopId: string) {
      const [seq] = await db
        .insert(expenseSequences)
        .values({ workshopId, lastNumber: 1 })
        .onConflictDoUpdate({ target: expenseSequences.workshopId, set: { lastNumber: sql`${expenseSequences.lastNumber} + 1` } })
        .returning({ n: expenseSequences.lastNumber })
      return seq!.n
    },

    async search(workshopId: string, f: ExpenseFilters & { limit: number; offset: number }) {
      const w = where(workshopId, f)
      const [items, totals] = await Promise.all([
        db.select().from(expenses).where(w).orderBy(desc(expenses.spentOn), desc(expenses.number)).limit(f.limit).offset(f.offset),
        db.select({ total: count() }).from(expenses).where(w),
      ])
      return { items, total: totals[0]?.total ?? 0 }
    },

    /** Totales por categoría de lo filtrado, sin cancelados. */
    summary(workshopId: string, f: ExpenseFilters) {
      return db
        .select({
          category: expenses.category,
          total: sql<string>`sum(${expenses.total})::numeric(14,2)`,
          count: count(),
        })
        .from(expenses)
        .where(and(where(workshopId, f), isNull(expenses.cancelledAt)))
        .groupBy(expenses.category)
    },

    async get(workshopId: string, id: string, { lock = false } = {}) {
      const query = db
        .select()
        .from(expenses)
        .where(and(eq(expenses.workshopId, workshopId), eq(expenses.id, id)))
      const [row] = await (lock ? query.for('update') : query)
      return row ?? null
    },

    listLines(workshopId: string, expenseIds: string[]) {
      if (expenseIds.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(expenseLines)
        .where(and(eq(expenseLines.workshopId, workshopId), inArray(expenseLines.expenseId, expenseIds)))
        .orderBy(asc(expenseLines.position))
    },

    async byCfdiUuid(workshopId: string, uuid: string) {
      const [row] = await db
        .select({ id: expenses.id, number: expenses.number })
        .from(expenses)
        .where(and(eq(expenses.workshopId, workshopId), eq(expenses.cfdiUuid, uuid), isNull(expenses.cancelledAt)))
      return row ?? null
    },

    async insert(workshopId: string, data: ExpenseData & { number: number; createdById: string }) {
      const { lines, ...expense } = data
      const [row] = await db
        .insert(expenses)
        .values({ ...expense, workshopId })
        .returning()
      await insertLines(workshopId, row!.id, lines)
      return row!
    },

    async update(workshopId: string, id: string, data: ExpenseData) {
      const { lines, ...expense } = data
      await db
        .update(expenses)
        .set(expense)
        .where(and(eq(expenses.workshopId, workshopId), eq(expenses.id, id)))
      await db.delete(expenseLines).where(and(eq(expenseLines.workshopId, workshopId), eq(expenseLines.expenseId, id)))
      await insertLines(workshopId, id, lines)
    },

    async cancel(workshopId: string, id: string, data: { cancelledById: string; cancelReason: string }) {
      await db
        .update(expenses)
        .set({ ...data, cancelledAt: new Date() })
        .where(and(eq(expenses.workshopId, workshopId), eq(expenses.id, id)))
    },

    /** Gastos a crédito vigentes (de un proveedor o por id): las facturas por pagar de este módulo. */
    creditExpenses(workshopId: string, opts: { supplierId?: string; ids?: string[] }) {
      const conds = [eq(expenses.workshopId, workshopId), eq(expenses.paymentTerms, 'credit'), isNull(expenses.cancelledAt)]
      if (opts.supplierId) conds.push(eq(expenses.supplierId, opts.supplierId))
      if (opts.ids) conds.push(opts.ids.length ? inArray(expenses.id, opts.ids) : sql`false`)
      return db
        .select()
        .from(expenses)
        .where(and(...conds))
        .orderBy(asc(expenses.dueOn), asc(expenses.number))
    },
  }
}

export type ExpensesRepo = ReturnType<typeof createExpensesRepo>
