import { describe, expect, it } from 'vitest'
import { defaultExplorerOrigin, resolveNetworkBrowser } from '../shared/explorers'
import { defaultNativeDecimals, defaultNativeSymbol, inferNetworkScope, inferWalletType, mapCurrency, mapNetwork, mapToken } from '../electron/main/catalog/map'
import { loadBuiltinCatalog } from '../electron/main/catalog/builtin'
import { bundleFromPreset, parseLookupPayload } from '../electron/main/catalog/lookup'
import { matchNetworkPreset } from '../shared/networkPresets'

describe('目录映射', () => {
  it('网络 type 映射为 bitcoin / web3 / tron / solana', () => {
    expect(inferWalletType('bitcoin')).toBe('bitcoin')
    expect(inferWalletType('tron')).toBe('tron')
    expect(inferWalletType('web3')).toBe('web3')
    expect(inferWalletType('solana')).toBe('solana')
    expect(inferWalletType('dogecoin')).toBe('dogecoin')
    expect(inferWalletType('doge')).toBe('dogecoin')
  })

  it('chainId / chainName 含 test 时判定测试网', () => {
    expect(inferNetworkScope('Mainnet', '比特币主网络')).toBe('mainnet')
    expect(inferNetworkScope('11155111', 'Sepolia')).toBe('testnet')
    expect(inferNetworkScope('1029', 'Nile')).toBe('testnet')
  })

  it('常见链补默认区块链浏览器', () => {
    expect(defaultExplorerOrigin({ walletType: 'web3', chainId: '1', networkScope: 'mainnet' })).toBe('https://etherscan.io')
    expect(defaultExplorerOrigin({ walletType: 'tron', chainId: '195', networkScope: 'mainnet' })).toBe('https://tronscan.org')
    expect(
      resolveNetworkBrowser({
        browser: null,
        walletType: 'web3',
        chainId: '42161',
        networkScope: 'mainnet',
      }),
    ).toBe('https://arbiscan.io')
  })

  it('mapNetwork 产出本地 NetworkRecord', () => {
    const record = mapNetwork(
      {
        id: '1',
        networkId: 'ethereum',
        networkName: 'Ethereum',
        chainId: '1',
        chainName: '以太坊主网',
        type: 'web3',
        coinEasy: 'ETH',
        rpcUrl: '/proxy/infura/1',
      },
      123,
    )
    expect(record).toMatchObject({
      id: '1',
      walletType: 'web3',
      networkScope: 'mainnet',
      coinEasy: 'ETH',
      browser: 'https://etherscan.io',
      source: 'builtin',
      syncedAt: 123,
    })
    expect(
      mapNetwork(
        {
          id: 'x',
          networkName: 'Custom',
          chainId: '999',
          type: 'web3',
          blockchainExplorer: 'https://scan.example.com',
        },
        1,
      )?.browser,
    ).toBe('https://scan.example.com')
  })

  it('mapToken 把 isToken=N 且合约为 0 视为原生币', () => {
    const native = mapToken(
      {
        id: 't1',
        tokenId: 'ethereum',
        symbol: 'ETH',
        decimals: 18,
        isToken: 'N',
        contractAddress: '0',
        tNetworkId: '1',
      },
      1,
    )
    expect(native?.isToken).toBe(false)
    expect(native?.contractAddress).toBeNull()

    const erc20 = mapToken(
      {
        id: 't2',
        symbol: 'USDT',
        decimals: 6,
        isToken: 'Y',
        contractAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
        tNetworkId: '1',
      },
      1,
    )
    expect(erc20?.isToken).toBe(true)
    expect(erc20?.contractAddress).toMatch(/^0x/)
  })

  it('mapCurrency 使用 currencyTypeCode，过滤未启用', () => {
    expect(mapCurrency({ id: '1', currencyTypeCode: 'usd', currencyTypeName: 'US Dollar', isEnable: 1 }, 1)).toMatchObject(
      { code: 'USD', name: 'US Dollar' },
    )
    expect(mapCurrency({ id: '2', currencyTypeCode: 'jpy', isEnable: 0 }, 1)).toBeNull()
  })
})

describe('内置目录 JSON', () => {
  it('能映射出网络、代币和法币', async () => {
    const { loadBuiltinCatalog } = await import('../electron/main/catalog/builtin')
    const catalog = loadBuiltinCatalog(1)
    expect(catalog.networks.length).toBeGreaterThanOrEqual(10)
    expect(catalog.tokens.length).toBeGreaterThanOrEqual(10)
    expect(catalog.currencies.map((item) => item.code)).toEqual(expect.arrayContaining(['USD', 'CNY']))
    expect(catalog.networks.some((item) => item.walletType === 'bitcoin')).toBe(true)
    expect(catalog.networks.some((item) => item.walletType === 'web3')).toBe(true)
    expect(catalog.networks.some((item) => item.walletType === 'tron')).toBe(true)
    expect(catalog.networks.some((item) => item.walletType === 'solana')).toBe(true)
    expect(catalog.networks.some((item) => item.walletType === 'dogecoin' && item.coinEasy === 'DOGE')).toBe(true)
    expect(catalog.tokens.some((item) => item.networkPk === '201' && item.symbol === 'DOGE' && item.decimals === 8)).toBe(
      true,
    )
    expect(catalog.tokens.some((item) => item.symbol === 'USDT' && item.isToken)).toBe(true)
    expect(catalog.networks.some((item) => item.chainId === '1' && item.browser === 'https://etherscan.io')).toBe(true)
    expect(catalog.networks.some((item) => item.chainId === '195' && item.browser === 'https://tronscan.org')).toBe(true)
    expect(catalog.networks.some((item) => item.chainId === '8453' && item.networkName === 'Base')).toBe(true)
    expect(catalog.networks.some((item) => item.chainId === '84532' && item.networkScope === 'testnet')).toBe(true)
    expect(catalog.tokens.some((item) => item.networkPk === '31' && item.symbol === 'ETH' && !item.isToken)).toBe(true)
    expect(catalog.tokens.some((item) => item.networkPk === '32' && item.symbol === 'ETH' && !item.isToken)).toBe(true)
    expect(
      catalog.tokens.some(
        (item) =>
          item.networkPk === '17' &&
          item.symbol === 'USDC' &&
          item.decimals === 18 &&
          item.contractAddress === '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
      ),
    ).toBe(true)
  })
})

describe('自定义网络原生币默认值', () => {
  it('按链类型给出精度和符号', () => {
    expect(defaultNativeDecimals('bitcoin')).toBe(8)
    expect(defaultNativeDecimals('web3')).toBe(18)
    expect(defaultNativeDecimals('tron')).toBe(6)
    expect(defaultNativeDecimals('solana')).toBe(9)
    expect(defaultNativeDecimals('dogecoin')).toBe(8)
    expect(defaultNativeSymbol('web3', 'POL')).toBe('POL')
    expect(defaultNativeSymbol('solana', null)).toBe('SOL')
    expect(defaultNativeSymbol('dogecoin', null)).toBe('DOGE')
  })

  it('按名称 / chainId 匹配常见链主币', () => {
    expect(matchNetworkPreset('base')).toMatchObject({ chainId: '8453', coinEasy: 'ETH', supported: true })
    expect(matchNetworkPreset('8453')).toMatchObject({ networkName: 'Base', coinEasy: 'ETH' })
    expect(matchNetworkPreset('base sepolia')).toMatchObject({ chainId: '84532', networkScope: 'testnet' })
    expect(matchNetworkPreset('84532')).toMatchObject({ networkName: 'Base Sepolia' })
    expect(matchNetworkPreset('xoc')).toMatchObject({ chainId: '3721', coinEasy: 'XOC', supported: true })
    expect(matchNetworkPreset('xone')).toMatchObject({ coinEasy: 'XOC' })
    expect(matchNetworkPreset('sui')).toMatchObject({ supported: false, coinEasy: 'SUI' })
    expect(matchNetworkPreset('ethereum')).toMatchObject({ chainId: '1', coinEasy: 'ETH', supported: true })
    expect(matchNetworkPreset('1')).toMatchObject({ networkName: 'Ethereum' })
    expect(matchNetworkPreset('arbitrum')).toMatchObject({ chainId: '42161', coinEasy: 'ETH', supported: true })
    expect(matchNetworkPreset('42161')).toMatchObject({ networkName: 'Arbitrum One' })
  })

  it('本地 Base 预设带主币 ETH 和热门 USDC/USDT', () => {
    const preset = matchNetworkPreset('base')
    expect(preset).toBeTruthy()
    const bundle = bundleFromPreset(preset!)
    expect(bundle.native?.symbol).toBe('ETH')
    expect(bundle.tokens.map((item) => item.symbol)).toEqual(['USDC', 'USDT'])
  })

  it('本地 Arbitrum One 预设带官方 USDC/USDT', () => {
    const preset = matchNetworkPreset('arbitrum one')
    expect(preset).toBeTruthy()
    const bundle = bundleFromPreset(preset!)
    expect(bundle.native?.symbol).toBe('ETH')
    expect(bundle.tokens).toEqual([
      expect.objectContaining({
        symbol: 'USDC',
        contractAddress: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      }),
      expect.objectContaining({
        symbol: 'USDT',
        contractAddress: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9',
      }),
    ])
  })

  it('本地 Ethereum 预设带官方 USDC/USDT/SOL', () => {
    const preset = matchNetworkPreset('ethereum')
    expect(preset).toBeTruthy()
    const bundle = bundleFromPreset(preset!)
    expect(bundle.native?.symbol).toBe('ETH')
    expect(bundle.tokens).toEqual([
      expect.objectContaining({
        symbol: 'USDC',
        contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      }),
      expect.objectContaining({
        symbol: 'USDT',
        contractAddress: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      }),
      expect.objectContaining({
        symbol: 'SOL',
        contractAddress: '0xD31a59c85aE9D8edEFeC411D448f90841571b89c',
      }),
    ])
  })

  it('内置目录给 Ethereum 带上 USDC/SOL，兑换和跨链桥都能选', () => {
    const ethTokens = loadBuiltinCatalog(1).tokens.filter((item) => item.networkPk === '5')
    expect(ethTokens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          symbol: 'USDC',
          isToken: true,
          contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        }),
        expect.objectContaining({
          symbol: 'USDT',
          isToken: true,
          contractAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
        }),
        expect.objectContaining({
          symbol: 'SOL',
          isToken: true,
          decimals: 9,
          contractAddress: '0xD31a59c85aE9D8edEFeC411D448f90841571b89c',
        }),
      ]),
    )
  })

  it('内置目录给 Arbitrum One 带上 USDC/USDT', () => {
    const arbTokens = loadBuiltinCatalog(1).tokens.filter((item) => item.networkPk === '7')
    expect(arbTokens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          symbol: 'USDC',
          isToken: true,
          contractAddress: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        }),
        expect.objectContaining({
          symbol: 'USDT',
          isToken: true,
          contractAddress: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9',
        }),
      ]),
    )
  })

  it('解析目录站 lookup 响应', () => {
    const result = parseLookupPayload({
      network: {
        id: '8453',
        networkName: 'Base',
        chainId: '8453',
        chainName: 'Mainnet',
        type: 'web3',
        coinEasy: 'ETH',
        coinId: 'ethereum',
        rpcUrl: 'https://mainnet.base.org',
      },
      native: {
        id: 'n1',
        symbol: 'ETH',
        decimals: 18,
        isToken: 'N',
        contractAddress: '0',
        tNetworkId: '8453',
      },
      tokens: [
        {
          id: 't1',
          symbol: 'USDC',
          decimals: 6,
          isToken: 'Y',
          contractAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
          tNetworkId: '8453',
        },
      ],
    })
    expect(result?.network).toMatchObject({ networkName: 'Base', chainId: '8453', coinEasy: 'ETH' })
    expect(result?.native?.symbol).toBe('ETH')
    expect(result?.tokens).toEqual([
      expect.objectContaining({ symbol: 'USDC', isToken: true }),
    ])
  })
})
