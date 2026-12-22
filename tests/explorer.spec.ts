import { describe, expect, it } from 'vitest'
import type { NetworkRecord } from '../shared/types'
import { addressExplorerUrl, explorerTabTitle, normalizeHttpsUrl, txExplorerUrl } from '../src/lib/explorer'

function network(partial: Partial<NetworkRecord> & Pick<NetworkRecord, 'walletType' | 'chainId'>): NetworkRecord {
  return {
    id: '1',
    networkId: 'x',
    networkName: 'X',
    chainName: 'X',
    chainType: null,
    coinId: null,
    coinEasy: null,
    rpcUrl: null,
    browser: null,
    icon: null,
    webAddress: null,
    supportGasTime: null,
    remark: null,
    networkScope: 'mainnet',
    source: 'builtin',
    syncedAt: 0,
    ...partial,
  }
}

describe('区块链浏览器地址', () => {
  it('EVM 按 chainId 拼 etherscan / arbiscan / bscscan', () => {
    expect(addressExplorerUrl(network({ walletType: 'web3', chainId: '1' }), '0xabc')).toBe(
      'https://etherscan.io/address/0xabc',
    )
    expect(addressExplorerUrl(network({ walletType: 'web3', chainId: '42161' }), '0xabc')).toBe(
      'https://arbiscan.io/address/0xabc',
    )
    expect(addressExplorerUrl(network({ walletType: 'web3', chainId: '56' }), '0xabc')).toBe(
      'https://bscscan.com/address/0xabc',
    )
    expect(addressExplorerUrl(network({ walletType: 'web3', chainId: '8453' }), '0xabc')).toBe(
      'https://basescan.org/address/0xabc',
    )
    expect(addressExplorerUrl(network({ walletType: 'web3', chainId: '84532' }), '0xabc')).toBe(
      'https://sepolia.basescan.org/address/0xabc',
    )
  })

  it('Bitcoin / TRON 走 mempool 与 tronscan', () => {
    expect(
      addressExplorerUrl(network({ walletType: 'bitcoin', chainId: 'Mainnet', networkScope: 'mainnet' }), 'bc1qxx'),
    ).toBe('https://mempool.space/address/bc1qxx')
    expect(
      addressExplorerUrl(network({ walletType: 'bitcoin', chainId: 'Testnet', networkScope: 'testnet' }), 'tb1qxx'),
    ).toBe('https://mempool.space/testnet/address/tb1qxx')
    expect(addressExplorerUrl(network({ walletType: 'tron', chainId: '195' }), 'Txyz')).toBe(
      'https://tronscan.org/#/address/Txyz',
    )
    expect(
      addressExplorerUrl(network({ walletType: 'solana', chainId: 'mainnet-beta', networkScope: 'mainnet' }), 'SoLxxx'),
    ).toBe('https://solscan.io/account/SoLxxx')
    expect(
      addressExplorerUrl(network({ walletType: 'solana', chainId: 'devnet', networkScope: 'testnet' }), 'SoLxxx'),
    ).toBe('https://solscan.io/account/SoLxxx?cluster=devnet')
    expect(
      addressExplorerUrl(network({ walletType: 'dogecoin', chainId: 'Mainnet', networkScope: 'mainnet' }), 'Dxxx'),
    ).toBe('https://dogechain.info/address/Dxxx')
  })

  it('未知 EVM 链回落到目录 browser 字段', () => {
    expect(
      addressExplorerUrl(
        network({ walletType: 'web3', chainId: '999', browser: 'https://scan.example.com/' }),
        '0xabc',
      ),
    ).toBe('https://scan.example.com/address/0xabc')
  })

  it('标签标题取 hostname', () => {
    expect(explorerTabTitle('https://etherscan.io/address/0xabc')).toBe('etherscan.io')
  })

  it('用户输入补 https，拒绝非 https', () => {
    expect(normalizeHttpsUrl('app.uniswap.org')).toBe('https://app.uniswap.org/')
    expect(normalizeHttpsUrl('https://app.uniswap.org/swap')).toBe('https://app.uniswap.org/swap')
    expect(normalizeHttpsUrl('  https://pancakeswap.finance  ')).toBe('https://pancakeswap.finance/')
    expect(normalizeHttpsUrl('http://example.com')).toBeNull()
    expect(normalizeHttpsUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeHttpsUrl('wc:abc')).toBeNull()
    expect(normalizeHttpsUrl('')).toBeNull()
  })

  it('交易哈希拼 tx 页', () => {
    expect(txExplorerUrl(network({ walletType: 'web3', chainId: '1' }), '0xdead')).toBe(
      'https://etherscan.io/tx/0xdead',
    )
    expect(txExplorerUrl(network({ walletType: 'bitcoin', chainId: 'Mainnet', networkScope: 'mainnet' }), 'ab')).toBe(
      'https://mempool.space/tx/ab',
    )
    expect(txExplorerUrl(network({ walletType: 'tron', chainId: '195' }), 'txid')).toBe(
      'https://tronscan.org/#/transaction/txid',
    )
    expect(
      txExplorerUrl(network({ walletType: 'solana', chainId: 'devnet', networkScope: 'testnet' }), 'sig'),
    ).toBe('https://solscan.io/tx/sig?cluster=devnet')
    expect(txExplorerUrl(network({ walletType: 'dogecoin', chainId: 'Mainnet', networkScope: 'mainnet' }), 'abc')).toBe(
      'https://dogechain.info/tx/abc',
    )
  })
})
