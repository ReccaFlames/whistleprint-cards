import { useEffect } from 'react'

type TelegramWebApp = {
  initData?: string
  initDataUnsafe?: {
    start_param?: string
  }
  viewportHeight?: number
  viewportStableHeight?: number
  ready?: () => void
  expand?: () => void
  onEvent?: (event: 'viewportChanged', handler: () => void) => void
  offEvent?: (event: 'viewportChanged', handler: () => void) => void
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp
    }
  }
}

export function readTelegramStartParam(): string | undefined {
  return window.Telegram?.WebApp?.initDataUnsafe?.start_param
}

export function readTelegramInitData(): string | undefined {
  return window.Telegram?.WebApp?.initData
}

export function useTelegramShell(): void {
  useEffect(() => {
    const webApp = window.Telegram?.WebApp
    webApp?.ready?.()
    webApp?.expand?.()

    const updateViewportHeight = () => {
      const telegramHeight =
        webApp?.viewportStableHeight ?? webApp?.viewportHeight
      const browserHeight =
        window.visualViewport?.height ?? window.innerHeight
      const height =
        typeof telegramHeight === 'number' && telegramHeight > 0
          ? telegramHeight
          : browserHeight

      document.documentElement.style.setProperty(
        '--app-height',
        `${Math.round(height)}px`,
      )
    }

    updateViewportHeight()
    window.addEventListener('resize', updateViewportHeight)
    window.visualViewport?.addEventListener('resize', updateViewportHeight)
    webApp?.onEvent?.('viewportChanged', updateViewportHeight)

    return () => {
      window.removeEventListener('resize', updateViewportHeight)
      window.visualViewport?.removeEventListener('resize', updateViewportHeight)
      webApp?.offEvent?.('viewportChanged', updateViewportHeight)
      document.documentElement.style.removeProperty('--app-height')
    }
  }, [])
}
