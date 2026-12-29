import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'

/** Buscador de una lista: se escribe local y avisa tras una pequeña pausa (la búsqueda vive en la URL). */
export function SearchBox({
  label,
  placeholder,
  value,
  onSearch,
  autoFocus,
}: {
  label: string
  placeholder: string
  value: string | undefined
  onSearch: (q: string | undefined) => void
  autoFocus?: boolean
}) {
  const [text, setText] = useState(value ?? '')
  useEffect(() => setText(value ?? ''), [value])
  useEffect(() => {
    const q = text.trim()
    if (q === (value ?? '')) return
    const t = setTimeout(() => onSearch(q || undefined), 300)
    return () => clearTimeout(t)
  }, [text, value, onSearch])

  return (
    <div className="relative w-full sm:max-w-md">
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        className="pl-9"
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoFocus={autoFocus}
      />
    </div>
  )
}
