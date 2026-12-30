import { redirect } from 'next/navigation'
import { getMyProfile } from '@/app/actions'
import { createClient } from '@/lib/supabase/server'
import { temModulo } from '@/lib/modulos'
import { FotosUnidade, type Foto } from '@/components/FotosUnidade'

export const dynamic = 'force-dynamic'

export default async function FotosPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const profile = await getMyProfile()
  if (!profile || (profile.role as string) === 'operador' || !temModulo(profile.role, profile.modulos, 'estoque')) redirect('/inventario')

  const q = ((await searchParams).q ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const supabase = await createClient()
  let consulta = supabase.from('unidade_fotos').select('*').order('created_at', { ascending: false }).limit(300)
  if (q) consulta = consulta.ilike('numero', `%${q}%`)
  const { data, error } = await consulta

  const linhas = (data ?? []) as Omit<Foto, 'url'>[]
  const urls = new Map<string, string>()
  if (linhas.length) {
    const { data: assinadas } = await supabase.storage.from('unidade-fotos').createSignedUrls(linhas.map(f => f.path), 3600)
    for (const a of assinadas ?? []) if (a.path && a.signedUrl) urls.set(a.path, a.signedUrl)
  }

  return (
    <FotosUnidade
      fotos={linhas.map(f => ({ ...f, url: urls.get(f.path) ?? '' }))}
      busca={q}
      erroCarga={error?.message ?? null}
      userId={profile.id}
      isAdmin={profile.role === 'admin'}
    />
  )
}
