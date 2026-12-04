import { exigirVendas } from '@/lib/vendas/server'
import { brl } from '@/lib/vendas/config'
import { calcLocacao } from '@/lib/vendas/locacao'
import { PrintButton } from '@/components/PrintButton'
import type { ItemSalvo, PropostaEntrada } from '../propostas-actions'
import type { ExtrasLoc } from '@/lib/vendas/locacao'

export const dynamic = 'force-dynamic'

const fmtData = (d: string | null) =>
  d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—'

const FORMAS: Record<string, string> = {
  pix: 'Pix', transferencia: 'Transferência', dinheiro: 'Dinheiro',
  cartao: 'Cartão', cheque: 'Cheque', outro: 'Outro',
}

const STATUS_P: Record<string, string> = {
  aberta: 'Aberta', vendida: 'Vendida', perdida: 'Perdida',
}
const STATUS_D: Record<string, string> = {
  aguardando_pagamento: 'Aguardando pgto', parcialmente_pago: 'Parcialmente pago',
  quitado: 'Quitado', liberado: 'Liberado ✓',
}

type PropostaRow = {
  id: string; codigo: string; cliente_nome: string; cidade: string | null
  tipo: 'venda' | 'locacao'; status: string; total: number; criado_em: string
  itens: ItemSalvo[]; dias: number | null; extras: Record<string, number | null> | null
  desconto: number | null
}
type PedidoRow = {
  id: string; codigo: string; cliente_nome: string; total: number; total_pago: number
  status: string; criado_em: string; proposta_codigo: string | null
  containers: { numero: string; tamanho: string }[]
}
type PagRow = {
  id: string; pedido_id: string; valor: number; forma: string; data_recebimento: string
  pedido_codigo: string; pedido_cliente: string
}

export default async function RelatorioMensalPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>
}) {
  const { mes: mesParam } = await searchParams
  const { supabase } = await exigirVendas()

  // Mês de referência (padrão = mês atual)
  const hoje = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }))
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`
  const mes = /^\d{4}-\d{2}$/.test(mesParam ?? '') ? mesParam! : mesAtual
  const [ano, m] = mes.split('-').map(Number)
  const iniUtc = new Date(Date.UTC(ano, m - 1, 1, 3)).toISOString()   // 00:00 BRT = 03:00 UTC
  const fimUtc = new Date(Date.UTC(ano, m,     1, 3)).toISOString()
  const iniRec = `${mes}-01`
  const fimRec = `${mes}-31`
  const mesLabel = new Date(Date.UTC(ano, m - 1, 15))
    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  // Propostas do mês
  const { data: props } = await supabase
    .from('cv_propostas')
    .select('id, codigo, cliente_nome, cidade, tipo, status, total, criado_em, itens, dias, extras, desconto')
    .gte('criado_em', iniUtc).lt('criado_em', fimUtc)
    .order('criado_em')
  const propostas = (props ?? []) as PropostaRow[]
  const proVendas  = propostas.filter(p => p.tipo === 'venda')
  const proLocacao = propostas.filter(p => p.tipo === 'locacao')

  // Pedidos do mês
  const { data: peds } = await supabase
    .from('cv_pedidos')
    .select('id, codigo, cliente_nome, total, total_pago, status, criado_em, proposta_codigo, containers')
    .gte('criado_em', iniUtc).lt('criado_em', fimUtc)
    .order('criado_em')
  const pedidos = (peds ?? []) as PedidoRow[]

  // Pagamentos recebidos no mês (via data_recebimento)
  const { data: pagsRaw } = await supabase
    .from('cv_pedido_pagamentos')
    .select('id, pedido_id, valor, forma, data_recebimento, cv_pedidos(codigo, cliente_nome)')
    .gte('data_recebimento', iniRec).lte('data_recebimento', fimRec)
    .order('data_recebimento')
  const pags: PagRow[] = ((pagsRaw ?? []) as {
    id: string; pedido_id: string; valor: number; forma: string; data_recebimento: string
    cv_pedidos: { codigo: string; cliente_nome: string } | null
  }[]).map(p => ({
    id: p.id, pedido_id: p.pedido_id, valor: p.valor, forma: p.forma,
    data_recebimento: p.data_recebimento,
    pedido_codigo: p.cv_pedidos?.codigo ?? '—',
    pedido_cliente: p.cv_pedidos?.cliente_nome ?? '—',
  }))

  // Totais
  const totalVendas   = proVendas.reduce((s, p) => s + p.total, 0)
  const totalLocacoes = proLocacao.reduce((s, p) => s + p.total, 0)
  const totalFaturado = totalVendas + totalLocacoes
  const totalRecebido = pags.reduce((s, p) => s + p.valor, 0)

  const vendidasFechadas = proVendas.filter(p => p.status === 'vendida')
  const vendidasAbertas  = proVendas.filter(p => p.status !== 'vendida')
  const locFechadas      = proLocacao.filter(p => p.status === 'vendida')
  const locAbertas       = proLocacao.filter(p => p.status !== 'vendida')

  // Recebimentos por forma de pagamento
  const porForma: Record<string, number> = {}
  for (const p of pags) porForma[p.forma] = (porForma[p.forma] ?? 0) + p.valor

  const geradoEm = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit',
  })

  // Helpers de estilo
  const TH = 'text-left px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200'
  const TD = 'px-3 py-2 text-sm border-b border-slate-100'
  const TDr = `${TD} text-right tabular-nums`

  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh', color: '#1e293b' }}>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: #fff !important; }
          @page { size: A4 portrait; margin: 12mm 15mm 18mm; }
          .pbreak { page-break-before: always; }
          table { font-size: 11pt; }
          /* Esconde estrutura do app — sidebar, topbar, bottomnav */
          aside, nav, header { display: none !important; }
          /* Remove overflow do container principal para imprimir tudo */
          .flex.h-screen, .flex-col.flex-1 { overflow: visible !important; height: auto !important; }
          main { overflow: visible !important; padding: 0 !important; }
        }
      `}</style>

      {/* Toolbar */}
      <div className="no-print sticky top-0 z-10 flex items-center gap-3 border-b border-slate-200 bg-white px-6 py-3 shadow-sm">
        <a href="/vendas/relatorio-mensal" className="text-sm text-slate-500 hover:underline">← Relatório mensal</a>
        <div className="flex-1" />
        <form className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600">Mês:
            <input type="month" name="mes" defaultValue={mes}
              className="ml-2 rounded border border-slate-300 px-2 py-1 text-sm" />
          </label>
          <button type="submit"
            className="rounded bg-slate-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-700">
            Filtrar
          </button>
        </form>
        <PrintButton />
      </div>

      <div className="mx-auto max-w-5xl px-4 py-8" id="report">
        {/* Cabeçalho */}
        <div className="mb-8 flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">MLA Containers</p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">
              Fechamento Mensal
            </h1>
            <p className="mt-1 text-lg text-slate-500 capitalize">{mesLabel}</p>
          </div>
          <div className="text-right text-xs text-slate-400">
            <p>Gerado em {geradoEm}</p>
            <p className="mt-1">{propostas.length} proposta(s) · {pedidos.length} pedido(s)</p>
          </div>
        </div>

        {/* KPIs */}
        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: 'Vendas propostas', valor: brl(totalVendas),   sub: `${proVendas.length} proposta(s)`, cor: '#1B4F8A' },
            { label: 'Locações propostas', valor: brl(totalLocacoes), sub: `${proLocacao.length} proposta(s)`, cor: '#d97706' },
            { label: 'Total faturado', valor: brl(totalFaturado), sub: 'vendas + locações', cor: '#0d1b2e', bold: true },
            { label: 'Recebido no mês', valor: brl(totalRecebido), sub: `${pags.length} pagamento(s)`, cor: '#16a34a', bold: true },
          ].map(k => (
            <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k.label}</p>
              <p className="mt-1 text-2xl font-bold" style={{ color: k.cor }}>{k.valor}</p>
              <p className="mt-0.5 text-xs text-slate-400">{k.sub}</p>
            </div>
          ))}
        </div>

        {/* ── VENDAS ── */}
        <section className="mb-8">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-800">Vendas do mês</h2>
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">
              {proVendas.length} proposta(s) · {brl(totalVendas)}
            </span>
          </div>

          {proVendas.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-400">Nenhuma proposta de venda neste mês.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Código</th>
                    <th className={TH}>Cliente</th>
                    <th className={TH}>Containers</th>
                    <th className={TH}>Situação</th>
                    <th className={TH}>Data</th>
                    <th className={`${TH} text-right`}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {proVendas.map(p => {
                    const ped = pedidos.find(d => d.proposta_codigo === p.codigo)
                    const conts = p.itens.filter(i => i.numero).map(i => i.numero).join(', ')
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className={TD}>
                          <a href={`/vendas/propostas/${p.id}`} className="font-mono font-semibold text-blue-700 hover:underline">
                            {p.codigo}
                          </a>
                          {ped && (
                            <a href={`/vendas/pedidos/${ped.id}`} className="ml-2 text-[11px] text-green-700 hover:underline">
                              → {ped.codigo}
                            </a>
                          )}
                        </td>
                        <td className={TD}>{p.cliente_nome}{p.cidade ? <span className="ml-1 text-slate-400">({p.cidade})</span> : null}</td>
                        <td className={`${TD} font-mono text-xs`}>{conts || '—'}</td>
                        <td className={TD}>
                          <span className="rounded px-1.5 py-0.5 text-xs font-semibold"
                            style={{ background: p.status === 'vendida' ? '#dcfce7' : p.status === 'perdida' ? '#f1f5f9' : '#fef9c3', color: p.status === 'vendida' ? '#166534' : p.status === 'perdida' ? '#64748b' : '#854d0e' }}>
                            {STATUS_P[p.status] ?? p.status}
                          </span>
                          {ped && (
                            <span className="ml-1 rounded px-1.5 py-0.5 text-xs font-semibold"
                              style={{ background: ped.status === 'liberado' ? '#d1fae5' : ped.status === 'quitado' ? '#dcfce7' : '#dbeafe', color: ped.status === 'liberado' ? '#065f46' : ped.status === 'quitado' ? '#166534' : '#1e40af' }}>
                              {STATUS_D[ped.status] ?? ped.status}
                            </span>
                          )}
                        </td>
                        <td className={TD}>{fmtData(p.criado_em)}</td>
                        <td className={TDr}>{brl(p.total)}</td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50">
                    <td colSpan={5} className="px-3 py-2 text-xs font-bold text-slate-600">
                      Total vendas · {vendidasFechadas.length} fechada(s) / {vendidasAbertas.length} em aberto
                    </td>
                    <td className="px-3 py-2 text-right text-sm font-bold tabular-nums" style={{ color: '#1B4F8A' }}>
                      {brl(totalVendas)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        {/* ── LOCAÇÕES ── */}
        <section className="mb-8">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-800">Locações do mês</h2>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
              {proLocacao.length} proposta(s) · {brl(totalLocacoes)}
            </span>
          </div>

          {proLocacao.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-400">Nenhuma proposta de locação neste mês.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Código</th>
                    <th className={TH}>Cliente</th>
                    <th className={TH}>Containers</th>
                    <th className={TH}>Prazo</th>
                    <th className={TH}>Situação</th>
                    <th className={TH}>Início</th>
                    <th className={`${TH} text-right`}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {proLocacao.map(p => {
                    const ex = p.extras ?? {}
                    const conts = p.itens.filter(i => i.numero).map(i => i.numero).join(', ')
                    const dias = p.dias ?? 0
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className={TD}>
                          <a href={`/vendas/propostas/${p.id}`} className="font-mono font-semibold text-amber-700 hover:underline">
                            {p.codigo}
                          </a>
                        </td>
                        <td className={TD}>{p.cliente_nome}{p.cidade ? <span className="ml-1 text-slate-400">({p.cidade})</span> : null}</td>
                        <td className={`${TD} font-mono text-xs`}>{conts || '—'}</td>
                        <td className={TD}>{dias > 0 ? `${dias} dia${dias !== 1 ? 's' : ''}` : '—'}</td>
                        <td className={TD}>
                          <span className="rounded px-1.5 py-0.5 text-xs font-semibold"
                            style={{ background: p.status === 'vendida' ? '#dcfce7' : p.status === 'perdida' ? '#f1f5f9' : '#fef9c3', color: p.status === 'vendida' ? '#166534' : p.status === 'perdida' ? '#64748b' : '#854d0e' }}>
                            {STATUS_P[p.status] ?? p.status}
                          </span>
                        </td>
                        <td className={TD}>{ex.inicio ? fmtData(ex.inicio as unknown as string) : fmtData(p.criado_em)}</td>
                        <td className={TDr}>{brl(p.total)}</td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50">
                    <td colSpan={6} className="px-3 py-2 text-xs font-bold text-slate-600">
                      Total locações · {locFechadas.length} fechada(s) / {locAbertas.length} em aberto
                    </td>
                    <td className="px-3 py-2 text-right text-sm font-bold tabular-nums" style={{ color: '#d97706' }}>
                      {brl(totalLocacoes)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        {/* ── RECEBIMENTOS ── */}
        <section className="mb-8 pbreak">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-800">Recebimentos do mês</h2>
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700">
              {pags.length} pagamento(s) · {brl(totalRecebido)}
            </span>
          </div>

          {pags.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-400">Nenhum pagamento recebido neste mês.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Data</th>
                    <th className={TH}>Pedido</th>
                    <th className={TH}>Cliente</th>
                    <th className={TH}>Forma</th>
                    <th className={`${TH} text-right`}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {pags.map(p => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className={TD}>{fmtData(p.data_recebimento + 'T12:00:00')}</td>
                      <td className={`${TD} font-mono font-semibold text-slate-700`}>{p.pedido_codigo}</td>
                      <td className={TD}>{p.pedido_cliente}</td>
                      <td className={TD}>{FORMAS[p.forma] ?? p.forma}</td>
                      <td className={TDr}>{brl(p.valor)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50">
                    <td colSpan={4} className="px-3 py-2 text-xs font-bold text-slate-600">Total recebido</td>
                    <td className="px-3 py-2 text-right text-sm font-bold tabular-nums text-green-700">{brl(totalRecebido)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Por forma */}
          {Object.keys(porForma).length > 0 && (
            <div className="mt-3 flex flex-wrap gap-3">
              {Object.entries(porForma).map(([f, v]) => (
                <div key={f} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{FORMAS[f] ?? f}</p>
                  <p className="text-lg font-bold text-green-700">{brl(v)}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── RESUMO FINAL ── */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-base font-bold text-slate-800">Resumo de fechamento — {mesLabel}</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-600">Propostas de venda ({proVendas.length})</span>
              <span className="font-semibold tabular-nums">{brl(totalVendas)}</span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-600">Propostas de locação ({proLocacao.length})</span>
              <span className="font-semibold tabular-nums">{brl(totalLocacoes)}</span>
            </div>
            <div className="flex justify-between border-b border-slate-200 pb-3 pt-1">
              <span className="font-bold text-slate-800">Total faturado / propostas</span>
              <span className="text-lg font-bold tabular-nums" style={{ color: '#0d1b2e' }}>{brl(totalFaturado)}</span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2 pt-2">
              <span className="font-bold text-green-800">Total efetivamente recebido</span>
              <span className="text-lg font-bold text-green-700 tabular-nums">{brl(totalRecebido)}</span>
            </div>
            {totalFaturado > totalRecebido && (
              <div className="flex justify-between pt-1">
                <span className="text-slate-500">Diferença (a receber / em aberto)</span>
                <span className="font-semibold text-amber-700 tabular-nums">{brl(totalFaturado - totalRecebido)}</span>
              </div>
            )}
          </div>
        </section>

        <p className="mt-6 text-center text-xs text-slate-400 no-print">
          MLA Containers · Relatório gerado em {geradoEm}
        </p>
      </div>
    </div>
  )
}
