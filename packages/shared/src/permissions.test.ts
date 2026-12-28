import { describe, expect, it } from 'vitest'
import { can, type Permission, PERMISSIONS } from './permissions.ts'
import type { Role } from './users.ts'

const all = Object.keys(PERMISSIONS) as Permission[]
const allowed = (role: Role) => all.filter((p) => can(role, p))

describe('permisos', () => {
  it('el mecánico solo entra a su vista', () => expect(allowed('mechanic')).toEqual(['work.use']))
  it('el Administrador puede todo lo del mostrador', () => expect(allowed('admin')).toEqual(all.filter((p) => p !== 'work.use')))
  it('Caja puede lo de Recepción y además paga a proveedores', () => {
    expect(allowed('cashier').filter((p) => !can('reception', p))).toEqual(['suppliers.pay'])
    expect(allowed('reception').filter((p) => !can('cashier', p))).toEqual([])
  })
  it('cancelar dinero es solo del Administrador', () => {
    for (const p of ['payments.cancel', 'suppliers.cancel', 'expenses.cancel'] as const) expect(PERMISSIONS[p]).toEqual(['admin'])
  })
})
