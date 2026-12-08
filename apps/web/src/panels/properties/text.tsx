import { usePrefs, setPrefs } from '../../prefs'
import { t } from '../../i18n'
import { ColorChoice } from '../../ColorChoice'
import { Select } from '../../Select'
import { Field, Section, YesNo } from '../../ui'

/** What the text tool writes with next, set here before the text is put on the drawing. */
export function TextTool() {
  const text = usePrefs((s) => s.textStyle)
  const set = (patch: Partial<typeof text>) => setPrefs({ textStyle: { ...text, ...patch } })
  return (
    <Section title={t('Text tool')}>
      <p className="hint">{t('These are the defaults for the next text. A text already on the drawing is changed in its own properties.')}</p>
      <label className="field">
        <span>{t('Font')}</span>
        <Select
          value={text.font}
          onChange={(font) => set({ font })}
          options={[
            { value: '', label: t('Sans-serif') },
            { value: '"Arial Narrow", sans-serif', label: t('Condensed') },
            { value: 'serif', label: t('Serif') },
            { value: 'monospace', label: t('Monospace') },
          ]}
        />
      </label>
      <Field label={t('Size')} numeric length value={text.size} onCommit={(size: number) => size > 0 && set({ size })} />
      <label className="field">
        <span>{t('Bold')}</span>
        <YesNo value={text.bold} label={t('Bold')} onChange={(bold) => set({ bold })} />
      </label>
      <label className="field">
        <span>{t('Color')}</span>
        <ColorChoice stored={text.color} fallback="#1f1f1f" unset={t('from layer')} commit={(color) => set({ color: color as string | undefined })} />
      </label>
      <label className="field">
        <span>{t('Alignment')}</span>
        <Select
          value={text.align}
          onChange={(align) => set({ align: align as typeof text.align })}
          options={[
            { value: 'left', label: t('Left') },
            { value: 'center', label: t('Centred') },
            { value: 'right', label: t('Right') },
          ]}
        />
      </label>
    </Section>
  )
}
