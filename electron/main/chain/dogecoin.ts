/**
 * Dogecoin 主网：余额、UTXO、签名、广播。默认走 BlockCypher，并跟随节点页选中的地址。
 * 费率不用接口返回的 high_fee_per_kb，那个数值对 DOGE 偏高；按 0.01 DOGE/kB。
 */
import * as btc from '@scure/btc-signer'
import { hexToBytes } from '@noble/hashes/utils'
import { DOGE_NETWORK, isDogecoinAddress } from '../derive/dogecoin'
import { dogecoinApiCandidates, networkByType, tryRpcUrls } from '../rpc/nodes'
import { setPreferredRpc } from '../rpc/preference'
import { providerGet, providerPost } from '../rpc/fetch'
import { joinRpcPath } from '../rpc/url'

/** 0.01 DOGE，低于此金额的找零并进矿工费 */
const DUST = 1_000_000n
/** koinu / byte。0.01 DOGE/kB = 10 koinu/byte */
const FEE_PER_BYTE = { low: 1, medium: 10, high: 50 }

export interface DogeUtxo {
  txid: string
  vout: number
  valueKoinu: number
}

export interface DogeFeeRates {
  low: number
  medium: number
  high: number
}

async function withDoge<T>(run: (base: string) => Promise<T>): Promise<T> {
  const { url, result } = await tryRpcUrls(dogecoinApiCandidates(), run)
  const network = networkByType('dogecoin', 'mainnet')
  if (network) setPreferredRpc(network.id, url)
  return result
}

function dogeGet<T>(path: string): Promise<T> {
  return withDoge((base) => providerGet<T>(joinRpcPath(base, path)))
}

function dogePost<T>(path: string, body: unknown): Promise<T> {
  return withDoge((base) => providerPost<T>(joinRpcPath(base, path), body))
}

export async function fetchDogeAddressStats(address: string): Promise<{
  confirmed: bigint
  unconfirmed: bigint
}> {
  const data = await dogeGet<{ balance?: number; unconfirmed_balance?: number }>(`addrs/${address}/balance`)
  return {
    confirmed: BigInt(data.balance ?? 0),
    unconfirmed: BigInt(data.unconfirmed_balance ?? 0),
  }
}

function mapRefs(refs: Array<Record<string, unknown>> | undefined): DogeUtxo[] {
  return (refs ?? [])
    .map((item) => ({
      txid: String(item.tx_hash ?? ''),
      vout: Number(item.tx_output_n ?? 0),
      valueKoinu: Number(item.value ?? 0),
    }))
    .filter((item) => item.txid && item.valueKoinu > 0)
}

export async function fetchDogeUtxos(address: string): Promise<DogeUtxo[]> {
  const data = await dogeGet<{
    txrefs?: Array<Record<string, unknown>>
    unconfirmed_txrefs?: Array<Record<string, unknown>>
  }>(`addrs/${address}?unspentOnly=true&limit=200`)
  return [...mapRefs(data.txrefs), ...mapRefs(data.unconfirmed_txrefs)]
}

export function dogeFeeRates(): DogeFeeRates {
  return { ...FEE_PER_BYTE }
}

async function fetchTxHex(txid: string): Promise<string> {
  const data = await dogeGet<{ hex?: string }>(`txs/${txid}?includeHex=true`)
  if (!data.hex) throw new Error(`无法获取交易 ${txid} 的原始 hex`)
  return data.hex
}

export async function fetchDogeAddressTxs(address: string): Promise<unknown> {
  return dogeGet(`addrs/${address}/full?limit=20`)
}

export async function fetchDogeTx(txid: string): Promise<unknown> {
  return dogeGet(`txs/${txid}`)
}

export function estimateDogeVsize(inputCount: number, outputCount: number): number {
  return Math.ceil(10 + inputCount * 148 + outputCount * 34)
}

function selectUtxos(
  utxos: DogeUtxo[],
  amount: bigint,
  feeRate: number,
  sendMax: boolean,
): { selected: DogeUtxo[]; fee: bigint; change: bigint } {
  const sorted = [...utxos].sort((a, b) => b.valueKoinu - a.valueKoinu)
  if (sorted.length === 0) throw new Error('没有可用 UTXO')
  if (sendMax) {
    const total = sorted.reduce((sum, item) => sum + BigInt(item.valueKoinu), 0n)
    const fee = BigInt(estimateDogeVsize(sorted.length, 1) * feeRate)
    if (total <= fee + DUST) throw new Error('余额不足以支付矿工费')
    return { selected: sorted, fee, change: 0n }
  }
  const selected: DogeUtxo[] = []
  let total = 0n
  for (const utxo of sorted) {
    selected.push(utxo)
    total += BigInt(utxo.valueKoinu)
    const feeWithChange = BigInt(estimateDogeVsize(selected.length, 2) * feeRate)
    if (total < amount + feeWithChange) continue
    const change = total - amount - feeWithChange
    if (change >= DUST) return { selected, fee: feeWithChange, change }
    const feeNoChange = BigInt(estimateDogeVsize(selected.length, 1) * feeRate)
    if (total >= amount + feeNoChange) return { selected, fee: total - amount, change: 0n }
  }
  throw new Error('余额不足以完成本次转账（含矿工费）')
}

export async function buildAndSignDogecoinTx(input: {
  fromAddress: string
  toAddress: string
  publicKeyHex: string
  privateKey: Uint8Array
  amountKoinu: bigint
  feeRate: number
  sendMax?: boolean
}): Promise<{ hex: string; feeKoinu: bigint }> {
  if (!isDogecoinAddress(input.toAddress)) throw new Error('收款地址不是有效的 Dogecoin 地址')
  const utxos = await fetchDogeUtxos(input.fromAddress)
  const selection = selectUtxos(utxos, input.amountKoinu, input.feeRate, Boolean(input.sendMax))
  const sendAmount = input.sendMax
    ? selection.selected.reduce((sum, item) => sum + BigInt(item.valueKoinu), 0n) - selection.fee
    : input.amountKoinu
  const publicKey = hexToBytes(input.publicKeyHex.replace(/^0x/, ''))
  const payment = btc.p2pkh(publicKey, DOGE_NETWORK)
  const tx = new btc.Transaction({ allowLegacyWitnessUtxo: true })
  for (const utxo of selection.selected) {
    tx.addInput({
      txid: hexToBytes(utxo.txid),
      index: utxo.vout,
      witnessUtxo: { script: payment.script, amount: BigInt(utxo.valueKoinu) },
      nonWitnessUtxo: hexToBytes(await fetchTxHex(utxo.txid)),
    })
  }
  tx.addOutputAddress(input.toAddress, sendAmount, DOGE_NETWORK)
  if (selection.change > 0n) tx.addOutputAddress(input.fromAddress, selection.change, DOGE_NETWORK)
  tx.sign(input.privateKey)
  tx.finalize()
  return { hex: tx.hex, feeKoinu: selection.fee }
}

export async function broadcastDogecoinTx(rawTxHex: string): Promise<string> {
  const result = await dogePost<{ tx?: { hash?: string }; hash?: string }>('txs/push', { tx: rawTxHex })
  const txid = result.tx?.hash ?? result.hash ?? ''
  if (!/^[a-f0-9]{64}$/i.test(txid)) throw new Error(`广播成功但未返回合法 txid：${txid}`)
  return txid
}

export function dogeExplorerTxUrl(txid: string): string {
  return `https://dogechain.info/tx/${txid}`
}
