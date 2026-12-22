import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import QRCode from 'qrcode'
import { IPC_EVENT } from '@shared/ipc'
import type {
  AccountRecord,
  BroadcastResult,
  FeeLevel,
  TokenRecord,
  TransferPreview,
  TronEnergyFeeMode,
} from '@shared/types'
import { accountApi, catalogApi, on, portfolioApi, transferApi } from '../lib/bridge'
import { useAccountBalances } from '../lib/accountBalances'
import { useTronResources } from '../lib/tronResources'
import { Alert, Button, Card, Field, Select } from '../components/ui'
import { TronResourcesCard } from '../components/TronResourcesCard'
import AddressBookPicker from '../components/AddressBookPicker'
import { AirdropPayerPicker, type AirdropPayer } from '../components/AirdropPayerPicker'
import { TokenSelect } from '../components/TokenSelect'
import { explorerTabTitle } from '../lib/explorer'
import { formatAmount, shorten } from '../lib/format'
import { useBrowserStore } from '../store/browserStore'
import { useWalletStore } from '../store/walletStore'
import { currentNetworkOf, useNetworkStore } from '../store/networkStore'
import { useT } from '../i18n'

interface NavState {
  tokenPk?: string
  accountId?: string
  networkPk?: string
  tab?: 'receive' | 'send'
}

function transferOutcome(status: BroadcastResult['transaction']['status'], t: ReturnType<typeof useT>) {
  if (status === 'failed') {
    return {
      title: t('transfer.failed'),
      detailKey: null,
      tone: 'error' as const,
      box: 'border-red-500/40 bg-red-500/10',
      titleClass: 'text-red-300',
    }
  }
  if (status === 'confirmed') {
    return {
      title: t('transfer.success'),
      detailKey: 'transfer.successDetail' as const,
      tone: 'success' as const,
      box: 'border-emerald-500/40 bg-emerald-500/10',
      titleClass: 'text-emerald-300',
    }
  }
  return {
    title: t('transfer.broadcasted'),
    detailKey: 'transfer.broadcastedDetail' as const,
    tone: 'pending' as const,
    box: 'border-honey-500/40 bg-honey-500/10',
    titleClass: 'text-honey-300',
  }
}

export default function TransferPage() {
  const t = useT()
  const location = useLocation()
  const nav = (location.state ?? {}) as NavState
  const currentWalletId = useWalletStore((s) => s.currentId)
  const networks = useNetworkStore((s) => s.networks)
  const networkPk = useNetworkStore((s) => s.currentPk)
  const selectNetwork = useNetworkStore((s) => s.select)
  const network = currentNetworkOf({ networks, currentPk: networkPk })
  const [tab, setTab] = useState<'receive' | 'send'>(nav.tab === 'receive' ? 'receive' : 'send')
  const [tokens, setTokens] = useState<TokenRecord[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [tokenPk, setTokenPk] = useState(nav.tokenPk ?? '')
  const [accountId, setAccountId] = useState(nav.accountId ?? '')
  const [payer, setPayer] = useState<AirdropPayer | null>(null)
  const [payerBalance, setPayerBalance] = useState<string | null>(null)
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [feeLevel, setFeeLevel] = useState<FeeLevel>('medium')
  const [customFeeRate, setCustomFeeRate] = useState('')
  const [energyFeeMode, setEnergyFeeMode] = useState<TronEnergyFeeMode>('burn')
  const [preview, setPreview] = useState<TransferPreview | null>(null)
  const [receipt, setReceipt] = useState<BroadcastResult | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<'preview' | 'submit' | null>(null)
  const busy = pending != null
  const openExplorer = useBrowserStore((s) => s.open)
  const balances = useAccountBalances(accountId, networkPk)
  const isTron = network?.walletType === 'tron'
  const tronResources = useTronResources(
    accountId,
    networkPk,
    Boolean(isTron && accountId),
    payer?.address,
  )
  const resultRef = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef(0)

  const account = accounts.find((item) => item.id === accountId)
  const token = tokens.find((item) => item.id === tokenPk)
  const tokenBalance = payerBalance ?? balances.of(tokenPk)
  const fromAddress = payer?.address ?? account?.address

  useEffect(() => () => window.clearTimeout(copiedTimer.current), [])

  useEffect(() => {
    setCopied(false)
    window.clearTimeout(copiedTimer.current)
  }, [fromAddress])

  const copyAddress = async () => {
    if (!fromAddress) return
    try {
      await navigator.clipboard.writeText(fromAddress)
      setCopied(true)
      window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(() => setCopied(false), 3000)
    } catch {
      setCopied(false)
    }
  }

  useEffect(() => {
    const state = (location.state ?? {}) as NavState
    if (state.tab === 'receive' || state.tab === 'send') setTab(state.tab)
    if (state.tokenPk) setTokenPk(state.tokenPk)
    if (state.accountId) setAccountId(state.accountId)
    if (state.networkPk) void selectNetwork(state.networkPk)
  }, [location.key])

  useEffect(() => {
    if (!currentWalletId) {
      setAccounts([])
      return
    }
    void accountApi.list(currentWalletId).then(setAccounts)
  }, [currentWalletId])

  useEffect(() => {
    if (!networkPk) {
      setTokens([])
      setTokenPk('')
      return
    }
    let alive = true
    setTokens([])
    void catalogApi
      .tokens(networkPk)
      .then((list) => {
        if (!alive) return
        setTokens(list)
        setTokenPk((pk) => (list.find((item) => item.id === pk) ? pk : list[0]?.id ?? ''))
      })
      .catch((err) => {
        if (!alive) return
        setTokens([])
        setTokenPk('')
        setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      alive = false
    }
  }, [networkPk])

  useEffect(() => {
    setPreview(null)
    setReceipt(null)
    setTo('')
    setAmount('')
  }, [networkPk])

  useEffect(() => {
    if (receipt) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [receipt?.txid])

  useEffect(() => {
    const txid = receipt?.txid
    if (!txid) return
    return on(IPC_EVENT.transactionUpdated, (payload) => {
      const record = (payload as { record?: BroadcastResult['transaction'] }).record
      if (!record || record.txid !== txid) return
      setReceipt((prev) => (prev ? { ...prev, transaction: record, explorerUrl: record.explorerUrl ?? prev.explorerUrl } : prev))
    })
  }, [receipt?.txid])

  const filteredAccounts = useMemo(() => {
    if (!network) return accounts
    return accounts.filter((item) => {
      if (item.walletType !== network.walletType) return false
      if (network.walletType === 'bitcoin' || network.walletType === 'dogecoin') {
        return item.networkScope === network.networkScope
      }
      return true
    })
  }, [accounts, network])

  useEffect(() => {
    const main = filteredAccounts[0]
    if (!main) {
      setAccountId('')
      setPayer(null)
      return
    }
    setAccountId((current) => current || main.id)
    setPayer((current) => {
      if (current?.hdKeyId) return { ...current, accountId: current.accountId || main.id }
      if (current && filteredAccounts.some((item) => item.id === current.accountId)) return current
      const preferred = filteredAccounts.find((item) => item.id === accountId) ?? main
      return {
        accountId: preferred.id,
        hdKeyId: null,
        address: preferred.address,
        label: preferred.id === main.id ? t('airdrop.mainAccount') : preferred.label || preferred.addressType || 'EVM',
      }
    })
  }, [filteredAccounts, accountId, t])

  useEffect(() => {
    if (!fromAddress) {
      setQr(null)
      return
    }
    void QRCode.toDataURL(fromAddress, { margin: 1, width: 220, color: { dark: '#11161f', light: '#fff7e6' } }).then(
      setQr,
    )
  }, [fromAddress])

  useEffect(() => {
    if (!fromAddress || !networkPk || !tokenPk) {
      setPayerBalance(null)
      return
    }
    let alive = true
    void portfolioApi
      .tokenBalances({ networkPk, tokenPk, addresses: [fromAddress] })
      .then((rows) => {
        if (alive) setPayerBalance(rows[0]?.balance ?? null)
      })
      .catch(() => {
        if (alive) setPayerBalance(null)
      })
    return () => {
      alive = false
    }
  }, [fromAddress, networkPk, tokenPk])

  useEffect(() => {
    setPreview(null)
  }, [payer?.address, payer?.hdKeyId])

  const run = async (kind: 'preview' | 'submit', fn: () => Promise<void>) => {
    setPending(kind)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPending(null)
    }
  }

  const outcome = receipt ? transferOutcome(receipt.transaction.status, t) : null

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-ink-200">{t('transfer.title')}</h1>
          <p className="mt-1 text-xs text-ink-500">
            {network ? network.networkName : t('transfer.needNetwork')}
            {' · '}
            {t('transfer.networkHint')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant={tab === 'receive' ? 'primary' : 'ghost'} onClick={() => setTab('receive')}>
            {t('transfer.receive')}
          </Button>
          <Button variant={tab === 'send' ? 'primary' : 'ghost'} onClick={() => setTab('send')}>
            {t('transfer.send')}
          </Button>
        </div>
      </div>

      {currentWalletId && network ? (
        <AirdropPayerPicker
          walletId={currentWalletId}
          accountId={accountId}
          walletType={network.walletType}
          networkScope={network.networkScope}
          networkPk={networkPk}
          tokenPk={tokenPk}
          tokenSymbol={token?.symbol ?? ''}
          label={t('transfer.account')}
          payer={payer}
          onSelect={(next) => {
            setPayer(next)
            setAccountId(next.accountId)
          }}
        />
      ) : (
        <p className="text-sm text-ink-400">{t('transfer.noAccount')}</p>
      )}

      {isTron && accountId ? (
        <TronResourcesCard
          resources={tronResources.resources}
          loading={tronResources.loading}
          error={tronResources.error}
          onRefresh={tronResources.reload}
        />
      ) : null}

      <Alert>{error}</Alert>
      {tab === 'send' && receipt && outcome ? (
        <div ref={resultRef} className={`rounded-xl border px-4 py-3 ${outcome.box}`}>
          <p className={`text-sm font-semibold ${outcome.titleClass}`}>{outcome.title}</p>
          {outcome.detailKey ? (
            <p className="mt-1 text-xs text-ink-300">
              {t(outcome.detailKey, {
                amount: formatAmount(receipt.transaction.amount),
                symbol: receipt.transaction.symbol,
                to: shorten(receipt.transaction.toAddress, 8, 6),
              })}
            </p>
          ) : null}
          {receipt.transaction.status !== 'failed' ? (
            <p className="mt-1 text-[11px] text-ink-400">
              {receipt.transaction.status === 'confirmed' ? t('transfer.confirmed') : t('transfer.pending')}
            </p>
          ) : null}
          <p className="sensitive mt-2 break-all font-mono text-[11px] text-ink-300">{receipt.txid}</p>
          {receipt.explorerUrl ? (
            <Button
              variant="ghost"
              className="mt-2 px-2 py-1 text-xs"
              onClick={() => openExplorer(receipt.explorerUrl!, explorerTabTitle(receipt.explorerUrl!))}
            >
              {t('transfer.openExplorer')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {tab === 'receive' ? (
        <Card title={t('transfer.receive')}>
          {!fromAddress ? (
            <p className="text-sm text-ink-400">{t('transfer.noAccountHint')}</p>
          ) : (
            <div className="space-y-4">
              <TokenSelect
                tokens={tokens}
                value={tokenPk}
                onChange={setTokenPk}
                balances={
                  payerBalance != null && tokenPk ? { ...balances.byToken, [tokenPk]: payerBalance } : balances.byToken
                }
              />
              <p className="text-[11px] text-ink-500">
                {balances.loading && tokenBalance == null
                  ? t('common.loading')
                  : t('common.balance', {
                      amount: tokenBalance != null ? formatAmount(tokenBalance) : '—',
                      symbol: token?.symbol ?? '',
                    })}
              </p>
              <div className="flex flex-col items-center gap-4">
                {qr ? <img src={qr} alt={t('transfer.qrAlt')} className="rounded-xl" /> : null}
                <p className="sensitive break-all text-center text-sm text-ink-200">{fromAddress}</p>
                <Button variant="ghost" onClick={() => void copyAddress()}>
                  {copied ? t('common.copied') : t('transfer.copyAddress')}
                </Button>
              </div>
            </div>
          )}
        </Card>
      ) : (
        <Card title={t('transfer.send')}>
          <div className="space-y-3">
            <TokenSelect
              tokens={tokens}
              value={tokenPk}
              onChange={setTokenPk}
              balances={
                payerBalance != null && tokenPk ? { ...balances.byToken, [tokenPk]: payerBalance } : balances.byToken
              }
            />
            {tokens.length === 0 ? (
              <p className="text-xs text-ink-500">{t('transfer.noToken')}</p>
            ) : (
              <p className="text-[11px] text-ink-600">{t('transfer.tokenCount', { count: tokens.length })}</p>
            )}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-medium text-ink-400">{t('transfer.to')}</span>
                {network ? (
                  <AddressBookPicker
                    walletType={network.walletType}
                    networkScope={network.networkScope}
                    onSelect={(entry) => setTo(entry.address)}
                  />
                ) : null}
              </div>
              <input
                className="sensitive w-full rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-ink-200 outline-none focus:border-honey-500"
                value={to}
                placeholder={t('transfer.toPlaceholder')}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
            <div>
              <Field
                label={`${t('common.amount')}${token ? ` (${token.symbol})` : ''}`}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-ink-500">
                <span>
                  {balances.loading && tokenBalance == null
                    ? t('common.loading')
                    : t('common.balance', {
                        amount: tokenBalance != null ? formatAmount(tokenBalance) : '—',
                        symbol: token?.symbol ?? '',
                      })}
                </span>
                <button
                  type="button"
                  className="text-honey-400 disabled:text-ink-600"
                  disabled={!tokenBalance || Number(tokenBalance) <= 0}
                  onClick={() => setAmount(tokenBalance ?? '')}
                >
                  {t('common.max')}
                </button>
              </div>
            </div>
            {network?.walletType !== 'tron' ? (
              <>
                <Select
                  label={t('common.fee')}
                  value={feeLevel}
                  onChange={(e) => setFeeLevel(e.target.value as FeeLevel)}
                >
                  <option value="low">{t('common.slow')}</option>
                  <option value="medium">{t('common.standard')}</option>
                  <option value="high">{t('common.fast')}</option>
                  <option value="custom">{t('common.custom')}</option>
                </Select>
                {feeLevel === 'custom' ? (
                  <Field
                    label={
                      network?.walletType === 'bitcoin' || network?.walletType === 'dogecoin'
                        ? t('transfer.customBtc')
                        : network?.walletType === 'solana'
                          ? t('transfer.customSol')
                          : t('transfer.customEvm')
                    }
                    value={customFeeRate}
                    onChange={(e) => setCustomFeeRate(e.target.value)}
                  />
                ) : null}
              </>
            ) : null}

            {preview ? (
              <div className="space-y-1 rounded-lg bg-ink-900 px-3 py-2 text-xs text-ink-400">
                <p>
                  {t('transfer.pay', {
                    amount: formatAmount(preview.amount),
                    symbol: preview.symbol,
                    to: shorten(preview.to),
                  })}
                </p>
                <p>{t('transfer.feeText', { fee: preview.feeText })}</p>
                {preview.energy ? (
                  <p>
                    {preview.energy.short
                      ? t('transfer.energyShort', {
                          left: preview.energy.left,
                          required: preview.energy.required,
                        })
                      : t('transfer.energyOk', { left: preview.energy.left, required: preview.energy.required })}
                  </p>
                ) : null}
                {preview.energy?.short ? (
                  <div className="mt-2 space-y-2">
                    <div className="space-y-0.5 text-ink-300">
                      {preview.energy.quote ? (
                        <p>
                          {t('transfer.energyCompare', {
                            rent: formatAmount(preview.energy.quote.priceTrx),
                            burn: formatAmount(preview.energy.burnTrx),
                          })}
                          {preview.energy.saveTrx && preview.energy.cheaper && preview.energy.cheaper !== 'same' ? (
                            <span className="ml-1 text-honey-400">
                              · {t('transfer.energySave', { trx: formatAmount(preview.energy.saveTrx) })}
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                      <p>
                        {t('transfer.energyTimeCompare', {
                          rent: t('transfer.energyRentTime'),
                          burn: t('transfer.energyBurnTime'),
                        })}
                        <span className="ml-1 text-honey-400">· {t('transfer.energyFaster')}</span>
                      </p>
                    </div>
                    <label className="flex items-start gap-2 text-ink-300">
                      <input
                        type="radio"
                        className="mt-0.5"
                        name="energy-fee"
                        checked={energyFeeMode === 'rent'}
                        disabled={!preview.energy.canRent || busy}
                        onChange={() =>
                          void run('preview', async () => {
                            setEnergyFeeMode('rent')
                            setPreview(
                              await transferApi.preview({
                                accountId: payer?.accountId || accountId,
                                hdKeyId: payer?.hdKeyId ?? null,
                                networkPk,
                                tokenPk,
                                to,
                                amount,
                                feeLevel,
                                customFeeRate: customFeeRate || undefined,
                                energyFeeMode: 'rent',
                              }),
                            )
                          })
                        }
                      />
                      <span>
                        {t('transfer.energyRent', {
                          trx: preview.energy.quote?.priceTrx ?? '—',
                          time: t('transfer.energyRentTime'),
                        })}
                        {preview.energy.cheaper === 'rent' ? (
                          <span className="ml-1 text-honey-400">{t('transfer.energySave', { trx: formatAmount(preview.energy.saveTrx) })}</span>
                        ) : null}
                        <span className="mt-0.5 block text-[11px] text-ink-600">{t('transfer.energyRentHint')}</span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 text-ink-300">
                      <input
                        type="radio"
                        className="mt-0.5"
                        name="energy-fee"
                        checked={energyFeeMode === 'burn'}
                        disabled={busy}
                        onChange={() =>
                          void run('preview', async () => {
                            setEnergyFeeMode('burn')
                            setPreview(
                              await transferApi.preview({
                                accountId: payer?.accountId || accountId,
                                hdKeyId: payer?.hdKeyId ?? null,
                                networkPk,
                                tokenPk,
                                to,
                                amount,
                                feeLevel,
                                customFeeRate: customFeeRate || undefined,
                                energyFeeMode: 'burn',
                              }),
                            )
                          })
                        }
                      />
                      <span>
                        {t('transfer.energyBurn', {
                          trx: preview.energy.burnTrx,
                          time: t('transfer.energyBurnTime'),
                        })}
                        {preview.energy.cheaper === 'burn' ? (
                          <span className="ml-1 text-honey-400">{t('transfer.energySave', { trx: formatAmount(preview.energy.saveTrx) })}</span>
                        ) : (
                          <span className="ml-1 text-honey-400">{t('transfer.energyFaster')}</span>
                        )}
                        <span className="mt-0.5 block text-[11px] text-ink-600">{t('transfer.energyBurnHint')}</span>
                      </span>
                    </label>
                    {!preview.energy.canRent && preview.energy.rentReason ? (
                      <p className="text-honey-400">{t('transfer.energyRentUnavailable', { reason: preview.energy.rentReason })}</p>
                    ) : null}
                  </div>
                ) : null}
                {preview.warnings.map((item) => (
                  <p key={item} className="text-honey-400">
                    {item}
                  </p>
                ))}
              </div>
            ) : null}

            <div className="flex gap-2">
              <Button
                variant="ghost"
                disabled={busy || !accountId || !tokenPk || !to || !amount}
                onClick={() =>
                  void run('preview', async () => {
                    setReceipt(null)
                    const next = await transferApi.preview({
                      accountId: payer?.accountId || accountId,
                      hdKeyId: payer?.hdKeyId ?? null,
                      networkPk,
                      tokenPk,
                      to,
                      amount,
                      feeLevel,
                      customFeeRate: customFeeRate || undefined,
                      energyFeeMode,
                    })
                    setPreview(next)
                    if (next.energy) setEnergyFeeMode(next.energy.selected)
                  })
                }
              >
                {t('common.preview')}
              </Button>
              <Button
                loading={pending === 'submit'}
                disabled={busy || !preview}
                onClick={() =>
                  void run('submit', async () => {
                    if (!preview) return
                    const result = await transferApi.submit(
                      preview.draftId,
                      preview.energy?.short ? energyFeeMode : undefined,
                    )
                    setReceipt(result)
                    setPreview(null)
                    balances.reload()
                    tronResources.reload()
                  })
                }
              >
                {pending === 'submit'
                  ? preview?.energy?.short && energyFeeMode === 'rent'
                    ? t('transfer.energyWaiting')
                    : t('transfer.submitting')
                  : t('transfer.signBroadcast')}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
