'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { checkDigit } from '@/lib/iso6346'

export type Foto = { id: string; numero: string; armador: string; path: string; legenda: string; user_id: string | null; user_email: string | null; created_at: string; url: string }

const ARMADORES = ['Evergreen', 'Maersk', 'Hapag-Lloyd', 'Log-In', 'ONE', 'Outro']
const campo = 'w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 placeholder:text-slate-400'

const limpar = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11)
const valido = (n: string) => /^[A-Z]{3}[UJZ]\d{7}$/.test(n) && checkDigit(n.slice(0, 3), n[3], n.slice(4, 10)) === Number(n[10])

// reduz a foto antes de enviar (máx. 2048 px) — economiza armazenamento e dados do celular
async function reduzir(arquivo: File): Promise<Blob> {
  const img = await createImageBitmap(arquivo, { imageOrientation: 'from-image' })
  const escala = Math.min(1, 2048 / Math.max(img.width, img.height))
  const tela = document.createElement('canvas')
  tela.width = Math.round(img.width * escala)
  tela.height = Math.round(img.height * escala)
  tela.getContext('2d')!.drawImage(img, 0, 0, tela.width, tela.height)
  return new Promise((ok, falha) => tela.toBlob(b => (b ? ok(b) : falha(new Error('Imagem inválida'))), 'image/jpeg', 0.85))
}

export function FotosUnidade({ fotos, busca, erroCarga, userId, isAdmin }: { fotos: Foto[]; busca: string; erroCarga: string | null; userId: string; isAdmin: boolean }) {
  const router = useRouter()
  const [numero, setNumero] = useState('')
  const [armador, setArmador] = useState(ARMADORES[0])
  const [legenda, setLegenda] = useState('')
  const [arquivos, setArquivos] = useState<File[]>([])
  const [chave, setChave] = useState(0)
  const [enviando, setEnviando] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; txt: string } | null>(null)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!valido(numero)) return setMsg({ ok: false, txt: 'Número inválido pela ISO 6346. Confira as letras e o dígito.' })
    if (!arquivos.length) return setMsg({ ok: false, txt: 'Escolha ao menos uma foto.' })
    setMsg(null)
    const supabase = createClient()
    let salvas = 0
    try {
      for (const [i, arquivo] of arquivos.entries()) {
        setEnviando(`Enviando ${i + 1} de ${arquivos.length}…`)
        const path = `${numero}/${crypto.randomUUID()}.jpg`
        const envio = await supabase.storage.from('unidade-fotos').upload(path, await reduzir(arquivo), { contentType: 'image/jpeg' })
        if (envio.error) throw new Error(envio.error.message)
        const { error } = await supabase.from('unidade_fotos').insert({ numero, armador, path, legenda: legenda.trim() })
        if (error) {
          await supabase.storage.from('unidade-fotos').remove([path])
          throw new Error(error.message)
        }
        salvas++
      }
      setMsg({ ok: true, txt: `${salvas} foto(s) salva(s) em ${numero}.` })
      setNumero(''); setLegenda(''); setArquivos([]); setChave(k => k + 1)
    } catch (err) {
      setMsg({ ok: false, txt: `${salvas} salva(s). Falhou: ${(err as Error).message}` })
    }
    setEnviando('')
    router.refresh()
  }

  async function apagar(f: Foto) {
    if (!confirm(`Apagar esta foto de ${f.numero}? Não dá para desfazer.`)) return
    const supabase = createClient()
    const { data, error } = await supabase.from('unidade_fotos').delete().eq('id', f.id).select('id')
    if (error || !data?.length) return setMsg({ ok: false, txt: error?.message ?? 'Sem permissão para apagar.' })
    await supabase.storage.from('unidade-fotos').remove([f.path])
    router.refresh()
  }

  const grupos = new Map<string, Foto[]>()
  for (const f of fotos) grupos.set(f.numero, [...(grupos.get(f.numero) ?? []), f])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold" style={{ color: '#0d1b2e' }}>Fotos por Unidade</h1>
        <p className="text-sm text-slate-500">Fotos guardadas pelo número do container (ISO 6346)</p>
      </div>

      <form onSubmit={enviar} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 grid gap-3 md:grid-cols-4">
        <div>
          <input className={`${campo} font-mono`} placeholder="Nº do container" value={numero} onChange={e => setNumero(limpar(e.target.value))} />
          {numero.length === 11 && (
            <p className="text-xs mt-1" style={{ color: valido(numero) ? '#16a34a' : '#dc2626' }}>{valido(numero) ? 'Dígito conferido' : 'Dígito não confere'}</p>
          )}
        </div>
        <select className={campo} value={armador} onChange={e => setArmador(e.target.value)}>
          {ARMADORES.map(a => <option key={a}>{a}</option>)}
        </select>
        <input className={campo} placeholder="Observação (opcional)" value={legenda} onChange={e => setLegenda(e.target.value)} />
        <input key={chave} type="file" accept="image/*" multiple className="text-sm self-center text-slate-700" onChange={e => setArquivos(Array.from(e.target.files ?? []))} />
        <button type="submit" disabled={!!enviando} className="md:col-span-4 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" style={{ background: '#1B4F8A' }}>
          {enviando || 'Salvar fotos'}
        </button>
        {msg && <p className="md:col-span-4 text-sm font-medium" style={{ color: msg.ok ? '#16a34a' : '#dc2626' }}>{msg.txt}</p>}
      </form>

      <form action="/fotos" className="flex gap-2">
        <input name="q" defaultValue={busca} placeholder="Buscar pelo número" className={`${campo} font-mono`} />
        <button className="rounded-xl px-4 text-sm font-semibold border border-slate-300 bg-white text-slate-700">Buscar</button>
      </form>

      {erroCarga && <p className="text-sm text-red-600">Erro ao carregar: {erroCarga}</p>}
      {!erroCarga && !grupos.size && <p className="text-sm text-slate-500">Nenhuma foto{busca ? ` para "${busca}"` : ' ainda'}.</p>}

      {[...grupos].map(([n, lista]) => (
        <section key={n} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <h2 className="font-bold font-mono mb-2" style={{ color: '#0d1b2e' }}>
            {n} <span className="font-sans text-xs font-normal text-slate-500">{lista[0].armador} · {lista.length} foto(s)</span>
          </h2>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {lista.map(f => (
              <figure key={f.id}>
                <a href={f.url} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt={`Foto do container ${n}`} loading="lazy" className="w-full aspect-square object-cover rounded-xl border border-slate-200" />
                </a>
                <figcaption className="text-[11px] text-slate-500 mt-1">
                  {new Date(f.created_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}{f.legenda ? ` · ${f.legenda}` : ''}
                  {(isAdmin || f.user_id === userId) && <button type="button" onClick={() => apagar(f)} className="ml-2 underline text-red-600">apagar</button>}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
