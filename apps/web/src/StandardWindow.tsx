import { useState } from 'react'
import { t } from './i18n'
import { PanelHeadSlot } from './panelHead'
import { DimensionStyles } from './panels/DimensionStylesPanel'
import { useWindows } from './windows'

/**
 * The Standard window: the fonts, line kinds and weights a drawing's dimensions are written with.
 * It is opened from the toolbar, where the drawing's standard belongs, rather than from a panel.
 */
export function StandardWindow() {
  const open = useWindows((s) => s.standardOpen)
  const [head, setHead] = useState<HTMLDivElement | null>(null)
  const close = () => useWindows.setState({ standardOpen: false })
  if (!open) return null
  return (
    <div className="palette-backdrop" onMouseDown={close}>
      <div className="dialog standard-window" role="dialog" aria-label={t('Standard')} onMouseDown={(e) => e.stopPropagation()}>
        <header>
          <h2>{t('Standard')}</h2>
          <div ref={setHead} className="standard-head-actions" />
          <button className="text-button" onClick={close}>
            {t('Close')}
          </button>
        </header>
        <div className="standard-window-body">
          <PanelHeadSlot.Provider value={head}>
            <DimensionStyles />
          </PanelHeadSlot.Provider>
        </div>
      </div>
    </div>
  )
}
