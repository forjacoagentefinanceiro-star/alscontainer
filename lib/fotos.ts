import { createClient } from '@/lib/supabase/client'

export type FotoUnidade = { id: string; numero: string; armador: string; path: string; legenda: string; user_id: string | null; created_at: string; url: string }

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

export const aceitaFotos = (numero: string) => /^[A-Z]{3}[UJZ]\d{7}$/.test(numero)

export async function enviarFoto(numero: string, arquivo: File, armador = '', legenda = '') {
  const supabase = createClient()
  const path = `${numero}/${crypto.randomUUID()}.jpg`
  const envio = await supabase.storage.from('unidade-fotos').upload(path, await reduzir(arquivo), { contentType: 'image/jpeg' })
  if (envio.error) throw new Error(envio.error.message)
  const { error } = await supabase.from('unidade_fotos').insert({ numero, armador, path, legenda })
  if (error) {
    await supabase.storage.from('unidade-fotos').remove([path])
    throw new Error(error.message)
  }
}

export async function listarFotos(numero: string): Promise<FotoUnidade[]> {
  const supabase = createClient()
  const { data } = await supabase.from('unidade_fotos').select('*').eq('numero', numero).order('created_at')
  if (!data?.length) return []
  const { data: urls } = await supabase.storage.from('unidade-fotos').createSignedUrls(data.map(f => f.path), 3600)
  return data.map(f => ({ ...f, url: urls?.find(u => u.path === f.path)?.signedUrl ?? '' })) as FotoUnidade[]
}

export async function contarFotos(): Promise<Record<string, number>> {
  const { data } = await createClient().from('unidade_fotos').select('numero')
  const total: Record<string, number> = {}
  for (const f of data ?? []) total[f.numero] = (total[f.numero] ?? 0) + 1
  return total
}
