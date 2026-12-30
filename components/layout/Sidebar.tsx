'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import {
  LayoutDashboard,
  BarChart3,
  Package2,
  Hash,
  Upload,
  FileCode2,
  Users,
  ClipboardCheck,
  History,
  Gauge,
  LineChart,
  FileText,
  FolderPlus,
  PanelLeftClose,
  PanelLeftOpen,
  ListChecks,
  CalendarDays,
  QrCode,
  DollarSign,
  CloudRain,
  Map as MapIcon,
  ClipboardList,
  RadioTower,
  Thermometer,
  Handshake,
  Megaphone,
  Tag,
  Camera,
} from 'lucide-react'
import { temModulo } from '@/lib/modulos'

type Item = { href: string; label: string; icon: typeof LayoutDashboard }
type Section = { label: string; items: Item[] }

const estoqueItems: Item[] = [
  { href: '/dashboard',             label: 'Dashboard',   icon: LayoutDashboard },
  { href: '/inventario',            label: 'Inventário',  icon: Package2        },
  { href: '/inventario/financeiro', label: 'Financeiro',  icon: DollarSign      },
  { href: '/fotos',                 label: 'Fotos por Unidade', icon: Camera   },
  { href: '/gerador',               label: 'Gerador ISO', icon: Hash            },
  { href: '/importar',              label: 'Importar',    icon: Upload          },
  { href: '/exportar',              label: 'Exportar',    icon: FileCode2       },
]

const checklistItem: Item = { href: '/checklist', label: 'Checklist', icon: ClipboardCheck }
const equipamentosItems: Item[] = [
  { href: '/equipamentos',              label: 'Painel',       icon: Gauge     },
  checklistItem,
  { href: '/historico',                 label: 'Histórico',    icon: History   },
  { href: '/equipamentos/indicadores',  label: 'Indicadores',  icon: LineChart },
  { href: '/equipamentos/relatorios',   label: 'Relatórios',   icon: FileText  },
]

const cadastrosItem:         Item = { href: '/cadastros',      label: 'Cadastros',          icon: FolderPlus  }
const usuariosItem:          Item = { href: '/usuarios',       label: 'Usuários',           icon: Users       }
const biItem:                Item = { href: '/bi',             label: 'BI Depot',           icon: BarChart3   }
const indicadoresTarefasItem:Item = { href: '/tarefas',        label: 'Indicadores Tarefas',icon: ListChecks  }
const monitoramentoItem:     Item = { href: '/monitoramento',  label: 'Monitoramento',      icon: CloudRain   }
const patioItem:             Item = { href: '/patio',          label: 'Mapa do Pátio',      icon: MapIcon     }
const patioHistoricoItem:    Item = { href: '/patio/historico', label: 'Histórico do Pátio', icon: ClipboardList }
const telemetriaAoVivoItem:  Item = { href: '/telemetria',           label: 'Posição Atual', icon: RadioTower     }
const telemetriaHistoricoItem: Item = { href: '/telemetria/historico', label: 'Histórico + Calor', icon: Thermometer }

const vendasItems: Item[] = [
  { href: '/vendas',           label: 'Funil',     icon: Handshake    },
  { href: '/vendas/leads',     label: 'Leads',     icon: Users        },
  { href: '/vendas/agenda',    label: 'Agenda',    icon: CalendarDays },
  { href: '/vendas/campanhas', label: 'Campanhas', icon: Megaphone    },
  { href: '/vendas/estoque',   label: 'Estoque',   icon: Tag          },
  { href: '/vendas/tipos',     label: 'Tipos e preços', icon: Tag     },
  { href: '/vendas/proposta',  label: 'Proposta de venda', icon: FileText },
  { href: '/vendas/proposta-locacao',  label: 'Proposta de locação', icon: FileText },
  { href: '/vendas/propostas', label: 'Propostas', icon: FileText },
  { href: '/vendas/pedidos',         label: 'Pedidos de venda',   icon: ClipboardList },
  { href: '/vendas/relatorio-mensal', label: 'Fechamento Mensal',  icon: BarChart3     },
]

const gestaoTarefasItems: Item[] = [
  { href: '/tarefas',        label: 'Tarefas', icon: ListChecks  },
  { href: '/tarefas/agenda', label: 'Agenda',  icon: CalendarDays },
  { href: '/tarefas/qrcode', label: 'QR Code', icon: QrCode      },
]

function NavLink({ item, active, collapsed }: { item: Item; active: boolean; collapsed: boolean }) {
  return (
    <Link
      href={item.href}
      title={collapsed ? item.label : undefined}
      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 relative"
      style={{
        background: active ? 'rgba(125,194,66,0.1)' : 'transparent',
        color: active ? '#7DC242' : '#4a6a8a',
      }}
      onMouseEnter={e => {
        if (!active) { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = '#8ca5c8' }
      }}
      onMouseLeave={e => {
        if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#4a6a8a' }
      }}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 rounded-full"
          style={{ width: 3, height: 20, background: '#7DC242' }} />
      )}
      <item.icon size={17} className="shrink-0" style={{ color: active ? '#7DC242' : 'inherit' }} />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  )
}

function SectionLabel({ children, collapsed, first }: { children: string; collapsed: boolean; first?: boolean }) {
  if (collapsed) {
    if (first) return null
    return <div className="mx-3 my-2" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }} />
  }
  return (
    <p className="px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-widest" style={{ color: '#3a5578' }}>
      {children}
    </p>
  )
}

export function Sidebar({ role, modulos, setor }: { role?: string; modulos?: string[] | null; setor?: string | null }) {
  const isOperador  = role === 'operador'
  const isAdmin     = role === 'admin'

  // admin sempre vê tudo; null = todos os módulos da role
  const podeVer = (key: string) => isAdmin || !modulos || modulos.includes(key)
  // setor no perfil restringe apenas editores/operadores — admin nunca perde acesso
  const setorRestringe = !!setor && !isAdmin
  const podeVerEstoque = !setorRestringe && podeVer('estoque')
  // Dashboard de containers (/dashboard) só para admin no estoque
  const estoqueItemsVisiveis = isAdmin ? estoqueItems : estoqueItems.filter(i => i.href !== '/dashboard')
  // Painel global (/equipamentos) oculto para editor/operador com setor — visão filtrada via checklist/indicadores
  const equipamentosItemsVisiveis = setorRestringe
    ? equipamentosItems.filter(i => i.href !== '/equipamentos')
    : equipamentosItems

  const configItems: Item[] = [
    ...(podeVer('cadastros') ? [cadastrosItem] : []),
    ...(isAdmin ? [usuariosItem] : []),
  ]

  const sections: Section[] = isOperador
    ? [{ label: 'Equipamentos', items: [checklistItem] }]
    : [
        ...(podeVer('equipamentos') ? [{ label: 'Equipamentos', items: equipamentosItemsVisiveis }] : []),
        ...(isAdmin ? [{ label: 'Telemetria', items: [telemetriaAoVivoItem, telemetriaHistoricoItem] }] : []),
        ...(podeVer('bi') ? [{ label: 'BI', items: isAdmin ? [biItem, indicadoresTarefasItem] : [biItem] }] : []),
        ...(temModulo(role, modulos, 'patio') ? [{ label: 'Pátio', items: isAdmin ? [patioItem, patioHistoricoItem] : [patioItem] }] : []),
        ...(podeVerEstoque ? [{ label: 'Estoque', items: estoqueItemsVisiveis }] : []),
        ...(temModulo(role, modulos, 'vendas') ? [{ label: 'Vendas', items: vendasItems }] : []),
        ...(podeVer('monitoramento') ? [{ label: 'Clima', items: [monitoramentoItem] }] : []),
        ...(isAdmin && podeVer('tarefas') ? [{ label: 'Ger. de Tarefas', items: gestaoTarefasItems }] : []),
        ...(configItems.length ? [{ label: 'Configurações', items: configItems }] : []),
      ]

  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  const isActive = (href: string) => pathname === href || (href !== '/tarefas' && href !== '/patio' && href !== '/vendas' && href !== '/telemetria' && pathname.startsWith(href + '/'))

  return (
    <aside
      className="hidden md:flex relative flex-col h-full shrink-0 transition-all duration-300 ease-in-out"
      style={{ width: collapsed ? 72 : 240, background: '#0d1b2e', borderRight: '1px solid rgba(255,255,255,0.06)' }}
    >
      {/* Logo */}
      <div style={{ background: '#1B4F8A', minHeight: 72, display: 'flex', alignItems: 'center', position: 'relative' }}>
        {collapsed ? (
          <div className="flex justify-center w-full py-3 px-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="ALS" style={{ height: 38, width: 'auto', objectFit: 'cover', objectPosition: 'left center' }} />
          </div>
        ) : (
          <div className="flex items-center justify-between w-full pr-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="ALS Logística" style={{ height: 72, width: 'auto', objectFit: 'contain' }} />
            <button
              onClick={() => setCollapsed(true)}
              className="p-1.5 rounded-lg transition-colors flex-shrink-0"
              style={{ color: 'rgba(255,255,255,0.5)' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = '#fff' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgba(255,255,255,0.5)' }}
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
        )}
      </div>

      {/* Botão reabrir */}
      {collapsed && (
        <button
          onClick={() => setCollapsed(false)}
          className="mx-auto mt-3 p-2 rounded-lg transition-colors"
          style={{ color: '#4a6a8a' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = '#8ca5c8' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#4a6a8a' }}
        >
          <PanelLeftOpen size={15} />
        </button>
      )}

      {/* Nav */}
      <nav className="flex-1 px-3 py-3 overflow-y-auto">
        {sections.map((sec, i) => (
          <div key={sec.label}>
            <SectionLabel collapsed={collapsed} first={i === 0}>{sec.label}</SectionLabel>
            <div className="space-y-0.5">
              {sec.items.map(item => <NavLink key={item.href} item={item} active={isActive(item.href)} collapsed={collapsed} />)}
            </div>
          </div>
        ))}
      </nav>

      {/* Rodapé */}
      {!collapsed && (
        <div className="px-4 pb-5 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#1e3560' }}>
            ALS Depot · v1.0
          </p>
        </div>
      )}
    </aside>
  )
}
