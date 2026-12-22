/**
 * Dogecoin 主网 Legacy 地址。BIP-44 coin type 3，P2PKH 以 D 开头。
 */
import * as btc from '@scure/btc-signer'

export const DOGE_NETWORK = {
  bech32: 'doge',
  pubKeyHash: 0x1e,
  scriptHash: 0x16,
  wif: 0x9e,
} as const

export function dogecoinAddressFromPublicKey(publicKey: Uint8Array): string {
  const address = btc.p2pkh(publicKey, DOGE_NETWORK).address
  if (!address) throw new Error('无法生成 Dogecoin 地址')
  return address
}

export function privateKeyToDogeWif(privateKey: Uint8Array): string {
  return btc.WIF(DOGE_NETWORK).encode(privateKey)
}

export function dogeWifToPrivateKey(wif: string): Uint8Array {
  return btc.WIF(DOGE_NETWORK).decode(wif.trim())
}

export function isDogecoinAddress(address: string): boolean {
  try {
    btc.Address(DOGE_NETWORK).decode(address.trim())
    return address.trim().startsWith('D') || address.trim().startsWith('9') || address.trim().startsWith('A')
  } catch {
    return false
  }
}
