import { describe, expect, it } from 'vitest'
import { IPC, IPC_CHANNELS } from '../shared/ipc'
import { navigationGroups } from '../shared/navigation'
import { translate } from '../shared/i18n'

describe('全网资产汇总', () => {
  it('导航和通道都挂上了汇总页', () => {
    const assets = navigationGroups.find((item) => item.id === 'assets')
    expect(assets?.items.map((item) => item.to)).toContain('/overview')
    expect(IPC.portfolioOverview).toBe('portfolio:overview')
    expect(IPC_CHANNELS).toContain(IPC.portfolioOverview)
    expect(translate('zh-CN', 'nav.overview')).toBe('全网汇总')
    expect(translate('en', 'overview.mainnetTotal', { code: 'USD' })).toBe('Mainnet total (USD)')
  })
})
