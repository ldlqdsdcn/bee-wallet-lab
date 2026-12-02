import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { WalletAddressHit } from '@shared/types'
import { walletApi } from '../lib/bridge'
import { bitcoinAddressLabel, shorten, walletTypeLabel } from '../lib/format'
import { useNetworkStore } from '../store/networkStore'
import { useWalletStore } from '../store/walletStore'
import { useT } from '../i18n'
import { Button, Field } from './ui'

export function WalletAddressSearch({ compact = false, onSwitched }: { compact?: boolean; onSwitched?: () => void }) {
  const t = useT()
  const navigate = useNavigate()
  const selectWallet = useWalletStore((s) => s.select)
  const networks = useNetworkStore((s) => s.networks)
  const selectNetwork = useNetworkStore((s) => s.select)
  const [address, setAddress] = useState('')
  const [hits, setHits] = useState<WalletAddressHit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [switching, setSwitching] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const search = async () => {
    setBusy(true)
    setError(null)
    try {
      setHits(await walletApi.lookupAddress(address))
    } catch (err) {
      setHits(null)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const switchTo = async (hit: WalletAddressHit) => {
    const key = `${hit.source}:${hit.accountId ?? hit.hdKeyId}`
    setSwitching(key)
    setError(null)
    try {
      await selectWallet(hit.walletId)
      const network = networks.find(
        (item) => item.walletType === hit.walletType && item.networkScope === hit.networkScope,
      )
      if (network) await selectNetwork(network.id)
      onSwitched?.()
      if (hit.source === 'hd') {
        navigate('/hd-assets', {
          state: {
            highlightAddress: hit.address,
            addressType: hit.addressType,
            hdKeyId: hit.hdKeyId,
          },
        })
      } else {
        navigate('/wallets', {
          state: { selectWalletId: hit.walletId, highlightAddress: hit.address },
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSwitching(null)
    }
  }

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <Field
        label={t('wallet.findByAddress')}
        hint={compact ? undefined : t('wallet.findByAddressHint')}
        placeholder={t('wallet.findByAddressPh')}
        value={address}
        onChange={(e) => {
          setAddress(e.target.value)
          setHits(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && address.trim() && !busy) void search()
        }}
      />
      <Button disabled={busy || !address.trim()} onClick={() => void search()}>
        {busy ? t('common.loading') : t('common.search')}
      </Button>
      {error ? <p className="text-xs text-red-300">{error}</p> : null}
      {hits && hits.length === 0 ? <p className="text-xs text-ink-500">{t('wallet.findNoMatch')}</p> : null}
      {hits && hits.length > 0 ? (
        <ul className="divide-y divide-ink-700 rounded-lg border border-ink-700">
          {hits.map((hit) => {
            const key = `${hit.source}:${hit.accountId ?? hit.hdKeyId}`
            return (
              <li key={key} className="flex items-start gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-ink-200">
                    {hit.walletName}
                    {hit.isCurrent ? (
                      <span className="ml-2 text-[10px] text-ink-500">{t('common.current')}</span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-ink-500">{shorten(hit.address, 12, 10)}</p>
                  <p className="mt-0.5 text-[11px] text-ink-600">
                    {hit.source === 'hd'
                      ? t('wallet.hitHd', { index: hit.addressIndex })
                      : t('wallet.hitAccount')}
                    {' · '}
                    {walletTypeLabel(hit.walletType)}
                    {hit.networkScope === 'testnet' ? ` · ${t('common.testnet')}` : ''}
                    {hit.addressType ? ` · ${bitcoinAddressLabel(hit.addressType)}` : ''}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  className="shrink-0 px-2 py-1 text-xs"
                  disabled={switching != null}
                  onClick={() => void switchTo(hit)}
                >
                  {switching === key ? t('common.loading') : t('wallet.switchTo')}
                </Button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
