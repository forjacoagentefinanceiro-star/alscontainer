'use client'

import { useEffect, useState } from 'react'
import { listarFotos, type FotoUnidade } from '@/lib/fotos'

// campo de fotos do cadastro: mostra as já salvas e junta as novas (câmera ou galeria)
export function FotosCampo({ numero, novas, onChange }: { numero: string; novas: File[]; onChange: (f: File[]) => void }) {
  const [salvas, setSalvas] = useState<FotoUnidade[]>([])
  const [previas, setPrevias] = useState<string[]>([])

  useEffect(() => { if (numero) listarFotos(numero).then(setSalvas) }, [numero, novas.length])
  useEffect(() => {
    const urls = novas.map(f => URL.createObjectURL(f))
    setPrevias(urls)
    return () => urls.forEach(u => URL.revokeObjectURL(u))
  }, [novas])

  const adicionar = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange([...novas, ...Array.from(e.target.files ?? [])])
    e.target.value = ''
  }
  const botao = 'flex-1 text-center rounded border py-2 text-sm font-semibold cursor-pointer'

  return (
    <div>
      <p className="text-xs font-medium text-gray-500 mb-1">Fotos {numero && salvas.length > 0 && `(${salvas.length} salvas)`}</p>
      {(salvas.length > 0 || previas.length > 0) && (
        <div className="grid grid-cols-4 gap-2 mb-2">
          {numero && salvas.map(f => (
            <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt="Foto salva" className="w-full aspect-square object-cover rounded border border-gray-200" />
            </a>
          ))}
          {previas.map((u, i) => (
            <button key={u} type="button" onClick={() => onChange(novas.filter((_, j) => j !== i))} className="relative" title="Remover">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="Foto a enviar" className="w-full aspect-square object-cover rounded border-2 border-blue-400" />
              <span className="absolute top-0.5 right-0.5 rounded-full bg-black/60 text-white text-xs w-5 h-5 leading-5">✕</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <label className={botao} style={{ borderColor: '#1B4F8A', color: '#1B4F8A' }}>
          📷 Câmera
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={adicionar} />
        </label>
        <label className={botao} style={{ borderColor: '#1B4F8A', color: '#1B4F8A' }}>
          🖼️ Galeria
          <input type="file" accept="image/*" multiple className="hidden" onChange={adicionar} />
        </label>
      </div>
    </div>
  )
}
