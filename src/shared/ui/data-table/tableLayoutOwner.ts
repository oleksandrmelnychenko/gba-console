import { createContext, useContext } from 'react'

export const TableLayoutOwnerContext = createContext<string | null>(null)

export function useTableLayoutKey(tableId: string) {
  const owner = useContext(TableLayoutOwnerContext)
  return owner ? `user:${encodeURIComponent(owner)}:${tableId}` : null
}
