'use client'

import { useEffect, useState } from 'react'
import { listarFotos, type FotoUnidade } from '@/lib/fotos'

/** Botão "📷 N" que abre as fotos da unidade numa janela, sem sair da tela. */
export function FotosVer({ numero, total }: { numero: string; total: number }) {
  const [aberto, setAberto] = useState(false)
  const [fotos, setFotos] = useState<FotoUnidade[] | null>(null)
  const [atual, setAtual] = useState(0)

  async function abrir() {
    setAberto(true)
    setAtual(0)
    setFotos(null)
    setFotos(await listarFotos(numero))
  }
  const passar = (d: number) => setAtual(a => (a + d + (fotos?.length || 1)) % (fotos?.length || 1))

  useEffect(() => {
    if (!aberto) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false)
      if (e.key === 'ArrowRight') passar(1)
      if (e.key === 'ArrowLeft') passar(-1)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  if (!total) return <span className="text-slate-400 text-xs">sem foto</span>
  const foto = fotos?.[atual]

  return (
    <>
      <button type="button" onClick={abrir} className="whitespace-nowrap rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">
        📷 Ver {total}
      </button>
      {aberto && (
        <div role="dialog" aria-label={`Fotos do container ${numero}`} onClick={() => setAberto(false)} className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3 text-white">
          <div className="flex items-center justify-between pb-2" onClick={e => e.stopPropagation()}>
            <span className="font-mono font-semibold">{numero}{fotos?.length ? ` · ${atual + 1}/${fotos.length}` : ''}</span>
            <span className="flex gap-4 text-sm">
              {foto && <a href={foto.url} target="_blank" rel="noreferrer" className="underline">Abrir original</a>}
              <button type="button" onClick={() => setAberto(false)} className="font-bold">Fechar ✕</button>
            </span>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center gap-2">
            {foto ? (
              <>
                <button type="button" aria-label="Foto anterior" onClick={e => { e.stopPropagation(); passar(-1) }} className="px-2 text-4xl">‹</button>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={foto.url} alt={`Container ${numero}, foto ${atual + 1}`} onClick={e => e.stopPropagation()} className="max-h-full min-w-0 max-w-full object-contain" />
                <button type="button" aria-label="Próxima foto" onClick={e => { e.stopPropagation(); passar(1) }} className="px-2 text-4xl">›</button>
              </>
            ) : <span>{fotos ? 'Não foi possível carregar as fotos.' : 'Carregando…'}</span>}
          </div>
          {!!fotos?.length && (
            <div className="flex justify-center gap-2 overflow-x-auto pt-2" onClick={e => e.stopPropagation()}>
              {fotos.map((f, i) => (
                <button type="button" key={f.id} onClick={() => setAtual(i)} className={`h-14 w-20 shrink-0 overflow-hidden rounded border-2 ${i === atual ? 'border-white' : 'border-transparent opacity-60'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  )
}
