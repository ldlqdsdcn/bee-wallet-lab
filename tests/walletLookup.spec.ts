import { describe, expect, it } from 'vitest'
import { IPC, IPC_CHANNELS } from '../shared/ipc'
import { normalizeAddressQuery } from '../electron/main/wallets/lookup'

describe('按地址查找钱包', () => {
  it('通道已加入白名单', () => {
    expect(IPC.walletLookupAddress).toBe('wallet:lookupAddress')
    expect(IPC_CHANNELS).toContain(IPC.walletLookupAddress)
  })

  it('去掉空白，空串查不到', () => {
    expect(normalizeAddressQuery('')).toBeNull()
    expect(normalizeAddressQuery('   ')).toBeNull()
    expect(normalizeAddressQuery(' 0xabc\n def ')).toBe('0xabcdef')
    expect(normalizeAddressQuery('TXYZabc')).toBe('TXYZabc')
  })
})
