import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AssetEntry, NetworkScope, PortfolioNetworkSummary, PortfolioOverview } from '@shared/types'
import { portfolioApi } from '../lib/bridge'
import { Alert, Button, Card } from '../components/ui'
import { NetworkIcon } from '../components/NetworkSelect'
import { bitcoinAddressLabel, formatAmount } from '../lib/format'
import { useWalletStore } from '../store/walletStore'
import { useNetworkStore } from '../store/networkStore'
import { useT } from '../i18n'

type ScopeFilter = 'all' | NetworkScope

function isZeroBalance(entry: AssetEntry): boolean {
  const balance = Number(entry.balance)
  const unconfirmed = Number(entry.unconfirmed ?? '0')
  return (!Number.isFinite(balance) || balance === 0) && (!Number.isFinite(unconfirmed) || unconfirmed === 0)
}

export default function OverviewPage() {
  const t = useT()
  const navigate = useNavigate()
  const currentWalletId = useWalletStore((s) => s.currentId)
  const currentWallet = useWalletStore((s) => s.current)
  const selectNetwork = useNetworkStore((s) => s.select)
  const [overview, setOverview] = useState<PortfolioOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [scope, setScope] = useState<ScopeFilter>('all')
  const [hideZero, setHideZero] = useState(false)

  const load = async () => {
    setBusy(true)
    setError(null)
    try {
      setOverview(await portfolioApi.overview())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    setOverview(null)
    void load()
  }, [currentWalletId])

  const networks = useMemo(() => {
    const rows = overview?.networks ?? []
    return rows
      .filter((network) => scope === 'all' || network.networkScope === scope)
      .map((network) => ({
        ...network,
        entries: hideZero ? network.entries.filter((entry) => !isZeroBalance(entry)) : network.entries,
      }))
      .filter((network) => network.entries.length > 0 || network.error)
  }, [overview, scope, hideZero])

  const openNetwork = async (networkPk: string) => {
    await selectNetwork(networkPk)
    navigate('/')
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-ink-200">{t('overview.title')}</h1>
          <p className="mt-1 text-xs text-ink-500">
            {currentWallet ? currentWallet.name : t('home.createWallet')}
            {' · '}
            {t('overview.hint')}
          </p>
        </div>
        <Button disabled={busy} onClick={() => void load()}>
          {busy ? t('home.refreshing') : t('home.refresh')}
        </Button>
      </div>

      <Alert>{error}</Alert>
      {overview?.offline ? (
        <p className="rounded-lg border border-honey-600/30 bg-honey-600/10 px-3 py-2 text-xs text-honey-400">
          {t('home.offline')}
        </p>
      ) : null}
      {overview?.priceError ? (
        <p className="rounded-lg border border-honey-600/30 bg-honey-600/10 px-3 py-2 text-xs text-honey-400">
          {overview.priceError}
        </p>
      ) : null}

      <Card>
        <p className="text-xs text-ink-500">{t('overview.mainnetTotal', { code: overview?.currencyCode ?? 'USD' })}</p>
        <p className="mt-1 text-3xl font-semibold text-ink-100">{overview?.totalCurrency ?? '--'}</p>
        <p className="mt-3 text-xs text-ink-500">
          {t('overview.testnetTotal', { code: overview?.currencyCode ?? 'USD' })}
          {' · '}
          {overview?.testnetTotalCurrency ?? '--'}
        </p>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'mainnet', 'testnet'] as const).map((item) => (
          <Button
            key={item}
            variant={scope === item ? 'primary' : 'ghost'}
            className="px-3 py-1 text-xs"
            onClick={() => setScope(item)}
          >
            {item === 'all' ? t('overview.all') : item === 'mainnet' ? t('common.mainnet') : t('common.testnet')}
          </Button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-ink-400">
          <input type="checkbox" checked={hideZero} onChange={(event) => setHideZero(event.target.checked)} />
          {t('overview.hideZero')}
        </label>
      </div>

      {!overview && busy ? <p className="text-sm text-ink-400">{t('common.loading')}</p> : null}
      {overview && overview.networks.length === 0 ? (
        <p className="text-sm text-ink-400">{t('overview.noNetwork')}</p>
      ) : null}
      {overview && overview.networks.length > 0 && networks.length === 0 ? (
        <p className="text-sm text-ink-400">{t('overview.empty')}</p>
      ) : null}

      {networks.map((network) => (
        <NetworkSummaryCard
          key={network.networkPk}
          network={network}
          currencyCode={overview?.currencyCode ?? 'USD'}
          onOpen={() => void openNetwork(network.networkPk)}
        />
      ))}
    </div>
  )
}

function NetworkSummaryCard({
  network,
  currencyCode,
  onOpen,
}: {
  network: PortfolioNetworkSummary
  currencyCode: string
  onOpen: () => void
}) {
  const t = useT()
  return (
    <Card
      title={network.networkName}
      action={
        <Button variant="ghost" className="px-2 py-1 text-xs" onClick={onOpen}>
          {t('overview.openNetwork')}
        </Button>
      }
    >
      <div className="mb-3 flex items-center gap-3">
        <NetworkIcon src={network.icon} name={network.networkName} size={28} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-500">
            {network.networkScope === 'testnet' ? t('common.testnet') : t('common.mainnet')}
            {network.chainId ? ` · ${network.chainId}` : ''}
          </p>
          {network.error ? <p className="truncate text-[11px] text-red-300">{network.error}</p> : null}
        </div>
        <div className="text-right">
          <p className="text-[11px] text-ink-500">{t('overview.networkTotal')}</p>
          <p className="text-sm text-ink-200">
            {network.totalCurrency ?? '--'} {currencyCode}
          </p>
        </div>
      </div>
      {network.entries.length === 0 ? (
        <p className="text-sm text-ink-400">{t('home.noAssets')}</p>
      ) : (
        <ul className="divide-y divide-ink-700">
          {network.entries.map((entry) => (
            <li key={entry.key} className="flex items-center gap-3 py-2">
              <NetworkIcon src={entry.iconUrl} name={entry.symbol} size={28} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-ink-200">{entry.name}</span>
                  {entry.addressType ? (
                    <span className="text-[10px] uppercase text-ink-500">{bitcoinAddressLabel(entry.addressType)}</span>
                  ) : null}
                  {entry.stale ? <span className="text-[10px] text-honey-400">{t('home.cached')}</span> : null}
                </div>
                {entry.error ? <p className="truncate text-[11px] text-ink-500">{entry.error}</p> : null}
              </div>
              <div className="text-right">
                <p className="text-sm text-ink-200">
                  {formatAmount(entry.balance)} {entry.symbol}
                </p>
                <p className="text-[11px] text-ink-500">
                  {entry.currencyBalance ?? '--'} {currencyCode}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
