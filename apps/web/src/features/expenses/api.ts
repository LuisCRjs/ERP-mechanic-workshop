import { type ExpenseInput, expenseListSchema, expenseSchema, type SearchExpensesInput } from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { suppliersKeys } from '@/features/suppliers/api'
import { api } from '@/lib/api'

export const expensesKeys = {
  all: ['expenses'] as const,
  list: (params: SearchExpensesInput) => [...expensesKeys.all, 'list', params] as const,
  detail: (id: string) => [...expensesKeys.all, 'detail', id] as const,
}

export function expensesQueryOptions(params: SearchExpensesInput) {
  return queryOptions({
    queryKey: expensesKeys.list(params),
    queryFn: async () => expenseListSchema.parse((await api.get('/expenses', { params })).data),
    placeholderData: keepPreviousData,
  })
}

export function expenseQueryOptions(id: string) {
  return queryOptions({
    queryKey: expensesKeys.detail(id),
    queryFn: async () => expenseSchema.parse((await api.get(`/expenses/${id}`)).data),
  })
}

/** Gasto vigente con ese folio fiscal, si ya se registró. */
export async function expenseByCfdi(uuid: string) {
  const { data } = await api.get(`/expenses/by-cfdi/${uuid}`)
  return z.object({ id: z.uuid(), number: z.number().int() }).nullable().parse(data)
}

/** Un gasto a crédito cambia lo que se debe: se refrescan también los saldos de proveedores. */
function useExpensesMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: expensesKeys.all }), queryClient.invalidateQueries({ queryKey: suppliersKeys.all })]),
  })
}

export const useSaveExpense = () =>
  useExpensesMutation(async ({ id, data }: { id?: string; data: ExpenseInput }) =>
    expenseSchema.parse((id ? await api.put(`/expenses/${id}`, data) : await api.post('/expenses', data)).data),
  )

export const useCancelExpense = () =>
  useExpensesMutation(async ({ id, reason }: { id: string; reason: string }) =>
    expenseSchema.parse((await api.post(`/expenses/${id}/cancel`, { reason })).data),
  )
