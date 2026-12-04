import { createClient } from '@/lib/supabase/server'
import { exigirVendas } from '@/lib/vendas/server'
import { brl } from '@/lib/vendas/config'
import { PrintButton } from '@/components/PrintButton'

export const dynamic = 'force-dynamic'

const fmtD = (d: string | null) =>
  d ? new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—'

const STATUS_D: Record<string, string> = {
  aguardando_pagamento: 'Aguard. pgto', parcialmente_pago: 'Parc. pago',
  quitado: 'Quitado', liberado: 'Liberado',
}
const FORMAS: Record<string, string> = {
  pix: 'Pix', transferencia: 'Transf.', dinheiro: 'Dinheiro',
  cartao: 'Cartão', cheque: 'Cheque', outro: 'Outro',
}
const CAT_LABEL: Record<string, string> = {
  Manutenção: 'Manutenção', Handling: 'Handling', Storage: 'Storage',
  Frete: 'Frete', Venda: 'Custo de venda', Outro: 'Outros',
}

type PedidoRow = {
  id: string; codigo: string; cliente_nome: string; cidade: string | null
  total: number; total_pago: number; status: string; criado_em: string
  containers: { numero: string; tamanho: string }[]
}
type LocacaoAtiva = {
  id: string; numero: string; tamanho: string; locatario: string | null
  locacao_inicio: string; locacao_fim: string | null
  valor_locacao_mensal: number; receita_mes: number
}
type DespesaRow = {
  id: string; container_numero: string; categoria: string
  valor: number; data: string; descricao: string | null
}
type PagRow = {
  id: string; valor: number; forma: string; data_recebimento: string
  pedido_codigo: string; pedido_cliente: string
}

export default async function RelatorioMensalPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>
}) {
  const { mes: mesParam } = await searchParams
  await exigirVendas()
  const supabase = await createClient()

  const hoje = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }))
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`
  const mes = /^\d{4}-\d{2}$/.test(mesParam ?? '') ? mesParam! : mesAtual
  const [ano, m] = mes.split('-').map(Number)
  const iniUtc = new Date(Date.UTC(ano, m - 1, 1, 3)).toISOString()
  const fimUtc = new Date(Date.UTC(ano, m, 1, 3)).toISOString()
  const ultimoDia = new Date(ano, m, 0).getDate()
  const iniRec = `${mes}-01`
  const fimRec = `${mes}-${String(ultimoDia).padStart(2, '0')}`
  const mesLabel = new Date(Date.UTC(ano, m - 1, 15))
    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const mesLabelCap = mesLabel.charAt(0).toUpperCase() + mesLabel.slice(1)
  const diasNoMes = ultimoDia

  // ── Pedidos de venda ──
  const { data: pedsRaw } = await supabase
    .from('cv_pedidos')
    .select('id, codigo, cliente_nome, cidade, containers, total, total_pago, status, criado_em')
    .gte('criado_em', iniUtc).lt('criado_em', fimUtc)
    .order('criado_em')
  const pedidos = (pedsRaw ?? []) as PedidoRow[]

  // ── Locações ativas no mês ──
  const { data: contsRaw } = await supabase
    .from('containers')
    .select('id, numero, tamanho, locatario, locacao_inicio, locacao_fim, valor_locacao_mensal')
    .not('locacao_inicio', 'is', null)
    .not('valor_locacao_mensal', 'is', null)
    .lte('locacao_inicio', fimRec)
    .order('numero')
  const locacoes: LocacaoAtiva[] = ((contsRaw ?? []) as {
    id: string; numero: string; tamanho: string; locatario: string | null
    locacao_inicio: string; locacao_fim: string | null; valor_locacao_mensal: number
  }[])
    .filter(c => !c.locacao_fim || c.locacao_fim >= iniRec)
    .map(c => {
      const ini = c.locacao_inicio > iniRec ? c.locacao_inicio : iniRec
      const fim = c.locacao_fim && c.locacao_fim < fimRec ? c.locacao_fim : fimRec
      const dias = Math.max(1,
        Math.floor((new Date(fim + 'T00:00:00').getTime() - new Date(ini + 'T00:00:00').getTime()) / 86400000) + 1
      )
      return {
        id: c.id, numero: c.numero, tamanho: c.tamanho, locatario: c.locatario,
        locacao_inicio: c.locacao_inicio, locacao_fim: c.locacao_fim,
        valor_locacao_mensal: c.valor_locacao_mensal,
        receita_mes: Math.round((c.valor_locacao_mensal / diasNoMes) * dias * 100) / 100,
      }
    })

  // ── Despesas do mês (container_lancamentos tipo=despesa) ──
  const { data: despRaw } = await supabase
    .from('container_lancamentos')
    .select('id, container_id, categoria, valor, data, descricao')
    .eq('tipo', 'despesa')
    .gte('data', iniRec).lte('data', fimRec)
    .order('data')
  const despBase = (despRaw ?? []) as { id: string; container_id: string; categoria: string; valor: number; data: string; descricao: string | null }[]

  const dContIds = [...new Set(despBase.map(d => d.container_id))]
  const dContMap: Record<string, string> = {}
  if (dContIds.length > 0) {
    const { data: dc } = await supabase.from('containers').select('id, numero').in('id', dContIds)
    for (const c of (dc ?? []) as { id: string; numero: string }[]) dContMap[c.id] = c.numero
  }
  const despesas: DespesaRow[] = despBase.map(d => ({
    id: d.id, container_numero: dContMap[d.container_id] ?? '—',
    categoria: d.categoria, valor: d.valor, data: d.data, descricao: d.descricao,
  }))

  // ── Pagamentos recebidos ──
  const { data: pagsRaw } = await supabase
    .from('cv_pedido_pagamentos')
    .select('id, valor, forma, data_recebimento, cv_pedidos(codigo, cliente_nome)')
    .gte('data_recebimento', iniRec).lte('data_recebimento', fimRec)
    .order('data_recebimento')
  const pags: PagRow[] = ((pagsRaw ?? []) as unknown as {
    id: string; valor: number; forma: string; data_recebimento: string
    cv_pedidos: { codigo: string; cliente_nome: string } | null
  }[]).map(p => ({
    id: p.id, valor: p.valor, forma: p.forma, data_recebimento: p.data_recebimento,
    pedido_codigo: p.cv_pedidos?.codigo ?? '—',
    pedido_cliente: p.cv_pedidos?.cliente_nome ?? '—',
  }))

  // ── Totais ──
  const isALS = (l: LocacaoAtiva) => (l.locatario ?? '').toUpperCase().includes('ALS')
  const locALS = locacoes.filter(isALS)
  const locExt = locacoes.filter(l => !isALS(l))
  const totalVendas    = pedidos.reduce((s, p) => s + p.total, 0)
  const totalLocacoes  = locacoes.reduce((s, l) => s + l.receita_mes, 0)
  const totalLocALS    = locALS.reduce((s, l) => s + l.receita_mes, 0)
  const totalFaturado  = totalVendas + totalLocacoes
  const totalDespesas  = despesas.reduce((s, d) => s + d.valor, 0)
  const totalPagsExt   = pags.reduce((s, p) => s + p.valor, 0)
  const totalRecebido  = totalPagsExt + totalLocALS
  const resultado      = totalRecebido - totalDespesas

  // Despesas por categoria
  const despPorCat: Record<string, number> = {}
  for (const d of despesas) despPorCat[d.categoria] = (despPorCat[d.categoria] ?? 0) + d.valor

  const geradoEm = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit',
  })

  /* ─── estilos de tabela ─── */
  const TH = 'px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 border-b border-slate-200 text-left'
  const THr = `${TH} text-right`
  const TD = 'px-3 py-2.5 text-[13px] border-b border-slate-100'
  const TDr = `${TD} text-right tabular-nums`
  const TDm = `${TD} font-mono text-[12px]`

  return (
    <div className="min-h-screen" style={{ background: '#f1f5f9' }}>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body, html { background: #fff !important; }
          @page { size: A4 portrait; margin: 10mm 12mm 15mm; }
          .pg { page-break-before: always; }
          aside, nav, header { display: none !important; }
          .flex.h-screen, .flex-col.flex-1 { overflow: visible !important; height: auto !important; }
          main { overflow: visible !important; padding: 0 !important; background: #fff !important; }
          .report-wrap { box-shadow: none !important; border-radius: 0 !important; }
          .report-page { padding: 0 !important; }
        }
        @media screen {
          .report-wrap { max-width: 820px; margin: 0 auto; }
        }
      `}</style>

      {/* Toolbar — só na tela */}
      <div className="no-print sticky top-0 z-10 flex items-center gap-3 border-b border-slate-200 bg-white px-6 py-3 shadow-sm">
        <span className="text-sm font-semibold text-slate-700">Fechamento Mensal · MLA Containers</span>
        <div className="flex-1" />
        <form className="flex items-center gap-2">
          <input type="month" name="mes" defaultValue={mes}
            className="rounded border border-slate-300 px-2 py-1 text-sm" />
          <button type="submit"
            className="rounded bg-slate-800 px-3 py-1.5 text-sm font-semibold text-white">
            Filtrar
          </button>
        </form>
        <PrintButton />
      </div>

      {/* Folha do relatório */}
      <div className="report-wrap py-6 px-4">
        <div className="report-wrap report-page bg-white shadow-sm" style={{ borderRadius: 8, padding: '32px 36px' }}>

          {/* ══ CABEÇALHO ══ */}
          <div className="flex items-start justify-between pb-5 mb-6" style={{ borderBottom: '2px solid #0d1b2e' }}>
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/containers/mla-logo.png" alt="MLA Containers" style={{ height: 56, width: 'auto', objectFit: 'contain' }} />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest" style={{ color: '#94a3b8' }}>Relatório Interno</p>
                <h1 className="text-2xl font-black leading-tight" style={{ color: '#0d1b2e' }}>Fechamento Mensal</h1>
                <p className="text-base font-semibold mt-0.5" style={{ color: '#475569' }}>{mesLabelCap}</p>
              </div>
            </div>
            <div className="text-right" style={{ color: '#94a3b8', fontSize: 11 }}>
              <p>Gerado em {geradoEm}</p>
              <p className="mt-1">{pedidos.length} venda(s) · {locacoes.length} locação(ões)</p>
            </div>
          </div>

          {/* ══ KPIs ══ */}
          <div className="grid grid-cols-4 gap-3 mb-7">
            {[
              { l: 'Receita de Vendas',   v: brl(totalVendas),   c: '#1B4F8A' },
              { l: 'Receita de Locações', v: brl(totalLocacoes), c: '#b45309' },
              { l: 'Total Faturado',      v: brl(totalFaturado), c: '#0d1b2e', bold: true },
              { l: 'Total Recebido',      v: brl(totalRecebido), c: '#15803d', bold: true },
            ].map(k => (
              <div key={k.l} style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: '10px 14px' }}>
                <p style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8' }}>{k.l}</p>
                <p style={{ fontSize: 20, fontWeight: k.bold ? 900 : 700, color: k.c, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{k.v}</p>
              </div>
            ))}
          </div>

          {/* ══ VENDAS ══ */}
          <div className="mb-7">
            <div className="flex items-center gap-3 mb-2">
              <h2 style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#1B4F8A' }}>
                1. Vendas Efetivadas
              </h2>
              <span style={{ fontSize: 11, color: '#64748b' }}>{pedidos.length} pedido(s) · {brl(totalVendas)}</span>
            </div>

            {pedidos.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8', padding: '10px 0' }}>Nenhum pedido de venda no período.</p>
            ) : (
              <table className="w-full" style={{ borderCollapse: 'collapse', border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
                <thead style={{ background: '#f8fafc' }}>
                  <tr>
                    <th className={TH}>Pedido</th>
                    <th className={TH}>Cliente</th>
                    <th className={TH}>Containers</th>
                    <th className={TH}>Situação</th>
                    <th className={TH}>Data</th>
                    <th className={THr}>Total</th>
                    <th className={THr}>Recebido</th>
                    <th className={THr}>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {pedidos.map(p => {
                    const saldo = Math.max(0, p.total - p.total_pago)
                    return (
                      <tr key={p.id}>
                        <td className={TDm}>
                          <a href={`/vendas/pedidos/${p.id}`} style={{ color: '#1B4F8A', fontWeight: 700 }}>{p.codigo}</a>
                        </td>
                        <td className={TD}>
                          <span style={{ fontWeight: 600 }}>{p.cliente_nome}</span>
                          {p.cidade && <span style={{ color: '#94a3b8', fontSize: 11 }}> · {p.cidade}</span>}
                        </td>
                        <td className={TDm} style={{ fontSize: 11 }}>
                          {p.containers.map(c => c.numero).join(', ') || '—'}
                        </td>
                        <td className={TD}>
                          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 4,
                            background: p.status === 'liberado' ? '#d1fae5' : p.status === 'quitado' ? '#dcfce7' : '#dbeafe',
                            color: p.status === 'liberado' ? '#065f46' : p.status === 'quitado' ? '#166534' : '#1e40af' }}>
                            {STATUS_D[p.status] ?? p.status}
                          </span>
                        </td>
                        <td className={TD} style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtD(p.criado_em)}</td>
                        <td className={TDr}>{brl(p.total)}</td>
                        <td className={TDr} style={{ color: '#15803d' }}>{brl(p.total_pago)}</td>
                        <td className={TDr} style={{ color: saldo > 0 ? '#dc2626' : '#15803d' }}>{brl(saldo)}</td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot style={{ background: '#f8fafc' }}>
                  <tr>
                    <td colSpan={5} style={{ padding: '8px 12px', fontSize: 11, fontWeight: 700, color: '#475569' }}>Total vendas</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', fontSize: 13, fontWeight: 800, color: '#1B4F8A', fontVariantNumeric: 'tabular-nums' }}>{brl(totalVendas)}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', fontSize: 13, fontWeight: 800, color: '#15803d', fontVariantNumeric: 'tabular-nums' }}>{brl(pedidos.reduce((s,p)=>s+p.total_pago,0))}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', fontSize: 13, fontWeight: 800, color: '#dc2626', fontVariantNumeric: 'tabular-nums' }}>{brl(pedidos.reduce((s,p)=>s+Math.max(0,p.total-p.total_pago),0))}</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>

          {/* ══ LOCAÇÕES ══ */}
          <div className="mb-7">
            <div className="flex items-center gap-3 mb-2">
              <h2 style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#b45309' }}>
                2. Receitas de Locação
              </h2>
              <span style={{ fontSize: 11, color: '#64748b' }}>{locacoes.length} container(s) · {brl(totalLocacoes)} · {locALS.length} ALS (auto-recebido)</span>
            </div>

            {locacoes.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8', padding: '10px 0' }}>Nenhum container locado no período.</p>
            ) : (
              <table className="w-full" style={{ borderCollapse: 'collapse', border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
                <thead style={{ background: '#f8fafc' }}>
                  <tr>
                    <th className={TH}>Container</th>
                    <th className={TH}>Locatário</th>
                    <th className={TH}>Período contrato</th>
                    <th className={THr}>Mensal</th>
                    <th className={THr}>Receita no mês</th>
                    <th className={TH}>Recebido</th>
                  </tr>
                </thead>
                <tbody>
                  {locacoes.map(l => (
                    <tr key={l.id}>
                      <td className={TDm}>{l.numero} <span style={{ color: '#94a3b8' }}>{l.tamanho}</span></td>
                      <td className={TD}>{l.locatario || '—'}</td>
                      <td className={TD} style={{ fontSize: 12 }}>
                        {fmtD(l.locacao_inicio)} → {l.locacao_fim ? fmtD(l.locacao_fim) : 'em aberto'}
                      </td>
                      <td className={TDr} style={{ color: '#64748b' }}>{brl(l.valor_locacao_mensal)}</td>
                      <td className={TDr} style={{ fontWeight: 700, color: '#b45309' }}>{brl(l.receita_mes)}</td>
                      <td className={TD}>
                        {isALS(l)
                          ? <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: '#d1fae5', color: '#065f46' }}>✓ ALS</span>
                          : <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 4, background: '#fef9c3', color: '#854d0e' }}>Pendente</span>
                        }
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot style={{ background: '#f8fafc' }}>
                  <tr>
                    <td colSpan={4} style={{ padding: '8px 12px', fontSize: 11, fontWeight: 700, color: '#475569' }}>
                      Total locações · {locALS.length} ALS auto-recebido / {locExt.length} externo(s)
                    </td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', fontSize: 13, fontWeight: 800, color: '#b45309', fontVariantNumeric: 'tabular-nums' }}>{brl(totalLocacoes)}</td>
                    <td style={{ padding: '8px 12px', fontSize: 11, fontWeight: 700, color: '#15803d' }}>{brl(totalLocALS)} recebido</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>

          {/* ══ DESPESAS ══ */}
          <div className="mb-7 pg">
            <div className="flex items-center gap-3 mb-2">
              <h2 style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#dc2626' }}>
                3. Despesas do Mês
              </h2>
              <span style={{ fontSize: 11, color: '#64748b' }}>{despesas.length} lançamento(s) · {brl(totalDespesas)}</span>
            </div>

            {despesas.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8', padding: '10px 0' }}>Nenhuma despesa lançada no período.</p>
            ) : (
              <>
                <table className="w-full" style={{ borderCollapse: 'collapse', border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
                  <thead style={{ background: '#f8fafc' }}>
                    <tr>
                      <th className={TH}>Data</th>
                      <th className={TH}>Container</th>
                      <th className={TH}>Categoria</th>
                      <th className={TH}>Descrição</th>
                      <th className={THr}>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {despesas.map(d => (
                      <tr key={d.id}>
                        <td className={TD} style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtD(d.data)}</td>
                        <td className={TDm}>{d.container_numero}</td>
                        <td className={TD}>
                          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: '#fee2e2', color: '#991b1b' }}>
                            {CAT_LABEL[d.categoria] ?? d.categoria}
                          </span>
                        </td>
                        <td className={TD} style={{ color: '#64748b', fontSize: 12 }}>{d.descricao || '—'}</td>
                        <td className={TDr} style={{ color: '#dc2626', fontWeight: 700 }}>{brl(d.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot style={{ background: '#f8fafc' }}>
                    <tr>
                      <td colSpan={4} style={{ padding: '8px 12px', fontSize: 11, fontWeight: 700, color: '#475569' }}>Total despesas</td>
                      <td style={{ padding: '8px 12px', textAlign: 'right', fontSize: 13, fontWeight: 800, color: '#dc2626', fontVariantNumeric: 'tabular-nums' }}>{brl(totalDespesas)}</td>
                    </tr>
                  </tfoot>
                </table>

                {/* Despesas por categoria */}
                {Object.keys(despPorCat).length > 1 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {Object.entries(despPorCat).map(([cat, val]) => (
                      <div key={cat} style={{ fontSize: 11, padding: '3px 10px', borderRadius: 20, border: '1px solid #fca5a5', color: '#7f1d1d' }}>
                        {CAT_LABEL[cat] ?? cat}: <strong>{brl(val)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* ══ RECEBIMENTOS EXTERNOS ══ */}
          {pags.length > 0 && (
            <div className="mb-7">
              <div className="flex items-center gap-3 mb-2">
                <h2 style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#15803d' }}>
                  4. Recebimentos Externos
                </h2>
                <span style={{ fontSize: 11, color: '#64748b' }}>{pags.length} pagamento(s) · {brl(totalPagsExt)}</span>
              </div>
              <table className="w-full" style={{ borderCollapse: 'collapse', border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
                <thead style={{ background: '#f8fafc' }}>
                  <tr>
                    <th className={TH}>Data</th>
                    <th className={TH}>Pedido</th>
                    <th className={TH}>Cliente</th>
                    <th className={TH}>Forma</th>
                    <th className={THr}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {pags.map(p => (
                    <tr key={p.id}>
                      <td className={TD} style={{ fontSize: 12 }}>{fmtD(p.data_recebimento)}</td>
                      <td className={TDm}>{p.pedido_codigo}</td>
                      <td className={TD}>{p.pedido_cliente}</td>
                      <td className={TD}>{FORMAS[p.forma] ?? p.forma}</td>
                      <td className={TDr} style={{ color: '#15803d', fontWeight: 700 }}>{brl(p.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ══ RESUMO FINAL ══ */}
          <div style={{ borderTop: '2px solid #0d1b2e', paddingTop: 20, marginTop: 8 }}>
            <h2 style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#0d1b2e', marginBottom: 14 }}>
              Resumo de Fechamento — {mesLabelCap}
            </h2>
            <div style={{ maxWidth: 420, marginLeft: 'auto' }}>
              {[
                { l: `Receita de vendas (${pedidos.length} pedido(s))`, v: brl(totalVendas), c: '#1B4F8A' },
                { l: `Receita de locação (${locacoes.length} container(s))`, v: brl(totalLocacoes), c: '#b45309' },
                { l: 'Total faturado', v: brl(totalFaturado), c: '#0d1b2e', bold: true, sep: true },
                ...(totalPagsExt > 0 ? [{ l: 'Recebimentos externos', v: brl(totalPagsExt), c: '#15803d' }] : []),
                ...(totalLocALS > 0 ? [{ l: `Loc. ALS auto-recebido (${locALS.length} cont.)`, v: brl(totalLocALS), c: '#15803d' }] : []),
                { l: 'Total recebido', v: brl(totalRecebido), c: '#15803d', bold: true },
                ...(totalDespesas > 0 ? [{ l: `Despesas do mês (${despesas.length} lanç.)`, v: `(${brl(totalDespesas)})`, c: '#dc2626' }] : []),
                ...(totalDespesas > 0 ? [{ l: 'Resultado líquido', v: brl(resultado), c: resultado >= 0 ? '#15803d' : '#dc2626', bold: true, sep: true }] : []),
              ].map((row, i) => (
                <div key={i} style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
                  padding: '6px 0',
                  borderTop: row.sep ? '1px solid #e2e8f0' : undefined,
                  marginTop: row.sep ? 4 : 0,
                }}>
                  <span style={{ fontSize: row.bold ? 14 : 13, fontWeight: row.bold ? 800 : 500, color: row.bold ? '#0d1b2e' : '#475569' }}>{row.l}</span>
                  <span style={{ fontSize: row.bold ? 16 : 13, fontWeight: row.bold ? 900 : 600, color: row.c, fontVariantNumeric: 'tabular-nums' }}>{row.v}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Rodapé */}
          <div style={{ marginTop: 32, paddingTop: 12, borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/containers/mla-logo.png" alt="MLA" style={{ height: 28, opacity: 0.4 }} />
            <span style={{ fontSize: 10, color: '#94a3b8' }}>MLA Containers · Relatório Confidencial · {geradoEm}</span>
          </div>

        </div>
      </div>
    </div>
  )
}
