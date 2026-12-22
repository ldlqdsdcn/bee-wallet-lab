/**
 * 主进程启动引导：数据库 -> 迁移 -> 保险库 -> IPC。
 */
import { getWorkspaceDirectory } from './workspace/state'
import { runMigrations } from './db/migrations'
import { closeDatabase, getDatabaseFilePath, openDatabase } from './db/sqlite'

import { initVault, disposeVault } from './security/vault'
import { registerAllIpc } from './ipc'
import { applyActiveProxy } from './net/proxy'
import { migrateLegacyProxy } from './net/proxies'
import { ensureDefaultFiat } from './db/repos/metaRepo'
import { disposeTransactionWatch } from './history/watch'
import { refreshCatalogAuthToken } from './backend/catalogAuth'
import { syncCatalog } from './catalog/sync'

let started = false

export async function bootstrap(): Promise<void> {
  if (started) return

  const db = openDatabase({ userDataDir: getWorkspaceDirectory() })
  const { from, to } = runMigrations(db)
  if (from !== to) {
    console.log(`[db] migrated schema ${from} -> ${to} at ${getDatabaseFilePath()}`)
  }

  initVault()
  migrateLegacyProxy()
  ensureDefaultFiat()
  try {
    await syncCatalog()
  } catch (err) {
    console.warn('[catalog] 启动装入内置目录失败', err instanceof Error ? err.message : err)
  }
  try {
    await applyActiveProxy()
  } catch (err) {
    console.warn('[proxy] 应用代理失败', err instanceof Error ? err.message : err)
  }
  registerAllIpc()
  try {
    await refreshCatalogAuthToken()
  } catch (err) {
    console.warn('[catalog] 启动鉴权失败', err instanceof Error ? err.message : err)
  }
  started = true
}

export function shutdown(): void {
  disposeTransactionWatch()
  disposeVault()
  closeDatabase()
  started = false
}
