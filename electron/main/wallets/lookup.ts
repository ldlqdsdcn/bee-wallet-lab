/**
 * 按地址在本地 accounts / hd_keys 里找所属钱包。Bee Wallet Lab 没有的地址不会命中。
 */
import type { WalletAddressHit } from '@shared/types'
import { findAccountRowsByAddress } from '../db/repos/accountRepo'
import { findHdKeyRowsByAddress } from '../db/repos/hdKeyRepo'
import { getDefaultWalletRow, getWalletRow } from '../db/repos/walletRepo'

export function normalizeAddressQuery(raw: string): string | null {
  const value = raw.trim().replace(/\s+/g, '')
  return value || null
}

export function lookupWalletsByAddress(raw: string): WalletAddressHit[] {
  const needle = normalizeAddressQuery(raw)
  if (!needle) return []
  const currentId = getDefaultWalletRow()?.id ?? null
  const hits: WalletAddressHit[] = []
  const seen = new Set<string>()

  for (const row of findAccountRowsByAddress(needle)) {
    if (!row.wallet_id) continue
    const wallet = getWalletRow(row.wallet_id)
    if (!wallet) continue
    const key = `account:${row.id}`
    if (seen.has(key)) continue
    seen.add(key)
    hits.push({
      walletId: wallet.id,
      walletName: wallet.name,
      isCurrent: wallet.id === currentId,
      source: 'account',
      address: row.address,
      walletType: row.wallet_type as WalletAddressHit['walletType'],
      networkScope: row.network_scope as WalletAddressHit['networkScope'],
      addressType: (row.address_type as WalletAddressHit['addressType']) ?? null,
      label: row.label,
      accountId: row.id,
      hdKeyId: null,
      addressIndex: row.address_index,
    })
  }

  for (const row of findHdKeyRowsByAddress(needle)) {
    const wallet = getWalletRow(row.wallet_id)
    if (!wallet) continue
    const key = `hd:${row.id}`
    if (seen.has(key)) continue
    seen.add(key)
    hits.push({
      walletId: wallet.id,
      walletName: wallet.name,
      isCurrent: wallet.id === currentId,
      source: 'hd',
      address: row.address,
      walletType: row.wallet_type as WalletAddressHit['walletType'],
      networkScope: (row.network_scope || 'mainnet') as WalletAddressHit['networkScope'],
      addressType: (row.address_type as WalletAddressHit['addressType']) ?? null,
      label: row.root_path,
      accountId: null,
      hdKeyId: row.id,
      addressIndex: row.address_index,
    })
  }

  return hits
}
