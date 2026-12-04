import { exigirVendas } from '@/lib/vendas/server'
import { brl } from '@/lib/vendas/config'
import { PrintButton } from '@/components/PrintButton'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const fmtData = (d: string | null) =>
  d ? new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—'

const FORMAS: Record<string, string> = {
  pix: 'Pix', transferencia: 'Transferência', dinheiro: 'Dinheiro',
  cartao: 'Cartão', cheque: 'Cheque', outro: 'Outro',
  locacao_als: 'Loc. ALS (interno)',
}
const STATUS_D: Record<string, string> = {
  aguardando_pagamento: 'Aguardando pgto', parcialmente_pago: 'Parcialmente pago',
  quitado: 'Quitado', liberado: 'Liberado ✓',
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
  await exigirVendas()
  const supabase = await createClient()

  // Mês de referência (padrão = mês atual)
  const hoje = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }))
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`
  const mes = /^\d{4}-\d{2}$/.test(mesParam ?? '') ? mesParam! : mesAtual
  const [ano, m] = mes.split('-').map(Number)
  const iniUtc = new Date(Date.UTC(ano, m - 1, 1, 3)).toISOString()
  const fimUtc = new Date(Date.UTC(ano, m,     1, 3)).toISOString()
  const iniRec = `${mes}-01`
  const ultimoDia = new Date(ano, m, 0).getDate()  // último dia real do mês
  const fimRec = `${mes}-${String(ultimoDia).padStart(2, '0')}`
  const mesLabel = new Date(Date.UTC(ano, m - 1, 15))
    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  // ── 1. Pedidos de venda do mês (vendas efetivadas) ──
  const { data: pedsRaw } = await supabase
    .from('cv_pedidos')
    .select('id, codigo, cliente_nome, cidade, containers, total, total_pago, status, criado_em')
    .gte('criado_em', iniUtc).lt('criado_em', fimUtc)
    .order('criado_em')
  const pedidos = (pedsRaw ?? []) as PedidoRow[]

  // ── 2. Containers com locação ativa/ocorrida no mês ──
  // Um container contribui ao mês se locacao_inicio <= fim_do_mes E (locacao_fim >= ini_do_mes OU locacao_fim IS NULL)
  const { data: contsRaw } = await supabase
    .from('containers')
    .select('id, numero, tamanho, locatario, locacao_inicio, locacao_fim, valor_locacao_mensal')
    .not('locacao_inicio', 'is', null)
    .not('valor_locacao_mensal', 'is', null)
    .lte('locacao_inicio', fimRec)   // início antes do fim do mês
    .order('numero')
  const contsLocacao = ((contsRaw ?? []) as {
    id: string; numero: string; tamanho: string; locatario: string | null
    locacao_inicio: string; locacao_fim: string | null; valor_locacao_mensal: number
  }[]).filter(c => {
    // descarta se terminou antes do início do mês
    if (c.locacao_fim && c.locacao_fim < iniRec) return false
    return true
  })

  // Calcula receita proporcional ao mês
  const diasNoMes = new Date(ano, m, 0).getDate()
  const lancsLocacao: LocacaoAtiva[] = contsLocacao.map(c => {
    const ini = c.locacao_inicio > iniRec ? c.locacao_inicio : iniRec
    const fim = c.locacao_fim && c.locacao_fim < fimRec ? c.locacao_fim : fimRec
    const dias = Math.max(1, Math.floor(
      (new Date(fim + 'T00:00:00').getTime() - new Date(ini + 'T00:00:00').getTime()) / 86400000
    ) + 1)
    const diario = c.valor_locacao_mensal / diasNoMes
    return {
      id: c.id, numero: c.numero, tamanho: c.tamanho, locatario: c.locatario,
      locacao_inicio: c.locacao_inicio, locacao_fim: c.locacao_fim,
      valor_locacao_mensal: c.valor_locacao_mensal,
      receita_mes: Math.round(diario * dias * 100) / 100,
    }
  })

  // ── 3. Pagamentos recebidos no mês ──
  const { data: pagsRaw } = await supabase
    .from('cv_pedido_pagamentos')
    .select('id, pedido_id, valor, forma, data_recebimento, cv_pedidos(codigo, cliente_nome)')
    .gte('data_recebimento', iniRec).lte('data_recebimento', fimRec)
    .order('data_recebimento')
  const pags: PagRow[] = ((pagsRaw ?? []) as unknown as {
    id: string; pedido_id: string; valor: number; forma: string; data_recebimento: string
    cv_pedidos: { codigo: string; cliente_nome: string } | null
  }[]).map(p => ({
    id: p.id, pedido_id: p.pedido_id, valor: p.valor, forma: p.forma,
    data_recebimento: p.data_recebimento,
    pedido_codigo: p.cv_pedidos?.codigo ?? '—',
    pedido_cliente: p.cv_pedidos?.cliente_nome ?? '—',
  }))

  // Totais
  const totalVendas   = pedidos.reduce((s, p) => s + p.total, 0)
  const totalLocacoes = lancsLocacao.reduce((s, l) => s + l.receita_mes, 0)
  const totalFaturado = totalVendas + totalLocacoes
  // Locações ALS são automaticamente recebidas (uso interno)
  const isALS = (loc: LocacaoAtiva) => (loc.locatario ?? '').toUpperCase().includes('ALS')
  const locacoesALS    = lancsLocacao.filter(isALS)
  const locacoesExternas = lancsLocacao.filter(l => !isALS(l))
  const totalLocALS    = locacoesALS.reduce((s, l) => s + l.receita_mes, 0)
  const totalPagsExt   = pags.reduce((s, p) => s + p.valor, 0)
  const totalRecebido  = totalPagsExt + totalLocALS

  // Recebimentos por forma
  const porForma: Record<string, number> = {}
  for (const p of pags) porForma[p.forma] = (porForma[p.forma] ?? 0) + p.valor
  if (totalLocALS > 0) porForma['locacao_als'] = (porForma['locacao_als'] ?? 0) + totalLocALS

  const geradoEm = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit',
  })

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
          aside, nav, header { display: none !important; }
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
            <h1 className="mt-1 text-3xl font-bold text-slate-900">Fechamento Mensal</h1>
            <p className="mt-1 text-lg text-slate-500 capitalize">{mesLabel}</p>
          </div>
          <div className="text-right text-xs text-slate-400">
            <p>Gerado em {geradoEm}</p>
            <p className="mt-1">{pedidos.length} venda(s) · {lancsLocacao.length} locação(ões)</p>
          </div>
        </div>

        {/* KPIs */}
        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: 'Vendas efetivadas', valor: brl(totalVendas),   sub: `${pedidos.length} pedido(s)`, cor: '#1B4F8A' },
            { label: 'Receita de locação', valor: brl(totalLocacoes), sub: `${lancsLocacao.length} container(s) locado(s)`, cor: '#d97706' },
            { label: 'Total faturado', valor: brl(totalFaturado), sub: 'vendas + locações', cor: '#0d1b2e' },
            { label: 'Recebido no mês', valor: brl(totalRecebido), sub: `${pags.length} pagamento(s)`, cor: '#16a34a' },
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
            <h2 className="text-base font-bold text-slate-800">Vendas efetivadas</h2>
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">
              {pedidos.length} pedido(s) · {brl(totalVendas)}
            </span>
          </div>

          {pedidos.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-400">Nenhum pedido de venda neste mês.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Pedido</th>
                    <th className={TH}>Cliente</th>
                    <th className={TH}>Containers</th>
                    <th className={TH}>Situação</th>
                    <th className={TH}>Data</th>
                    <th className={`${TH} text-right`}>Total</th>
                    <th className={`${TH} text-right`}>Recebido</th>
                    <th className={`${TH} text-right`}>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {pedidos.map(p => {
                    const saldo = Math.max(0, p.total - p.total_pago)
                    const conts = p.containers.map(c => c.numero).join(', ')
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className={TD}>
                          <a href={`/vendas/pedidos/${p.id}`} className="font-mono font-semibold text-blue-700 hover:underline">
                            {p.codigo}
                          </a>
                        </td>
                        <td className={TD}>
                          {p.cliente_nome}
                          {p.cidade && <span className="ml-1 text-slate-400">({p.cidade})</span>}
                        </td>
                        <td className={`${TD} font-mono text-xs`}>{conts || '—'}</td>
                        <td className={TD}>
                          <span className="rounded px-1.5 py-0.5 text-xs font-semibold"
                            style={{ background: p.status === 'liberado' ? '#d1fae5' : p.status === 'quitado' ? '#dcfce7' : '#dbeafe', color: p.status === 'liberado' ? '#065f46' : p.status === 'quitado' ? '#166534' : '#1e40af' }}>
                            {STATUS_D[p.status] ?? p.status}
                          </span>
                        </td>
                        <td className={TD}>{fmtData(p.criado_em)}</td>
                        <td className={TDr}>{brl(p.total)}</td>
                        <td className={TDr}><span className="text-green-700">{brl(p.total_pago)}</span></td>
                        <td className={TDr}><span style={{ color: saldo > 0 ? '#dc2626' : '#16a34a' }}>{brl(saldo)}</span></td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50">
                    <td colSpan={5} className="px-3 py-2 text-xs font-bold text-slate-600">Total vendas</td>
                    <td className="px-3 py-2 text-right text-sm font-bold tabular-nums" style={{ color: '#1B4F8A' }}>{brl(totalVendas)}</td>
                    <td className="px-3 py-2 text-right text-sm font-bold tabular-nums text-green-700">{brl(pedidos.reduce((s, p) => s + p.total_pago, 0))}</td>
                    <td className="px-3 py-2 text-right text-sm font-bold tabular-nums text-red-600">{brl(pedidos.reduce((s, p) => s + Math.max(0, p.total - p.total_pago), 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        {/* ── LOCAÇÕES ── */}
        <section className="mb-8">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-800">Receitas de locação</h2>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
              {lancsLocacao.length} container(s) · {brl(totalLocacoes)}
            </span>
            <span className="text-xs text-slate-400">— proporcional ao mês</span>
          </div>

          {lancsLocacao.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-400">Nenhum container locado neste mês.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Container</th>
                    <th className={TH}>Locatário</th>
                    <th className={TH}>Período</th>
                    <th className={`${TH} text-right`}>Mensal</th>
                    <th className={`${TH} text-right`}>Receita no mês</th>
                    <th className={TH}>Recebido</th>
                  </tr>
                </thead>
                <tbody>
                  {lancsLocacao.map(l => {
                    const als = isALS(l)
                    return (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className={`${TD} font-mono font-semibold text-slate-700`}>
                          {l.numero}
                          {l.tamanho && <span className="ml-1 text-slate-400">{l.tamanho}</span>}
                        </td>
                        <td className={TD}>{l.locatario || '—'}</td>
                        <td className={TD}>
                          {fmtData(l.locacao_inicio)} → {l.locacao_fim ? fmtData(l.locacao_fim) : 'em aberto'}
                        </td>
                        <td className={TDr}>{brl(l.valor_locacao_mensal)}</td>
                        <td className={TDr}><span className="font-semibold text-amber-700">{brl(l.receita_mes)}</span></td>
                        <td className={TD}>
                          {als
                            ? <span className="rounded px-1.5 py-0.5 text-xs font-semibold bg-green-100 text-green-700">✓ ALS</span>
                            : <span className="rounded px-1.5 py-0.5 text-xs font-semibold bg-slate-100 text-slate-500">Pendente</span>
                          }
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50">
                    <td colSpan={4} className="px-3 py-2 text-xs font-bold text-slate-600">
                      Total · {locacoesALS.length} ALS (auto-recebido) · {locacoesExternas.length} externo(s)
                    </td>
                    <td className="px-3 py-2 text-right text-sm font-bold tabular-nums" style={{ color: '#d97706' }}>{brl(totalLocacoes)}</td>
                    <td className="px-3 py-2 text-xs font-semibold text-green-700">{brl(totalLocALS)} recebido</td>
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
                      <td className={TD}>{fmtData(p.data_recebimento)}</td>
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
              <span className="text-slate-600">Vendas efetivadas ({pedidos.length} pedido(s))</span>
              <span className="font-semibold tabular-nums">{brl(totalVendas)}</span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-600">Receita de locação ({lancsLocacao.length} container(s))</span>
              <span className="font-semibold tabular-nums">{brl(totalLocacoes)}</span>
            </div>
            <div className="flex justify-between border-b border-slate-200 pb-3 pt-1">
              <span className="font-bold text-slate-800">Total faturado</span>
              <span className="text-lg font-bold tabular-nums" style={{ color: '#0d1b2e' }}>{brl(totalFaturado)}</span>
            </div>
            {totalPagsExt > 0 && (
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Pagamentos externos recebidos</span>
                <span className="font-semibold tabular-nums text-green-700">{brl(totalPagsExt)}</span>
              </div>
            )}
            {totalLocALS > 0 && (
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Loc. ALS — auto-recebido ({locacoesALS.length} container(s))</span>
                <span className="font-semibold tabular-nums text-green-700">{brl(totalLocALS)}</span>
              </div>
            )}
            <div className="flex justify-between border-b border-slate-200 pb-3 pt-1">
              <span className="font-bold text-green-800">Total efetivamente recebido</span>
              <span className="text-lg font-bold text-green-700 tabular-nums">{brl(totalRecebido)}</span>
            </div>
            {totalFaturado > totalRecebido && (
              <div className="flex justify-between pt-1">
                <span className="text-slate-500">A receber / em aberto</span>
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
