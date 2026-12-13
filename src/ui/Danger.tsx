// 取り消せない危険な操作をまとめて隔離する枠（GitHub の Danger Zone 相当）。見た目は styles/components/danger.css。

import IconAlertTriangle from '@tabler/icons-react/dist/esm/icons/IconAlertTriangle.mjs'
import { useId, type ReactNode } from 'react'

/**
 * 危険な操作をまとめる枠。赤テーマでも主ボタンや通常設定と見分けられるよう、危険色の枠・斜線ハザード帯・警告アイコンで示す。
 * 見出しの段は level（既定 h2。Spec や詳細パネルなど h2 の下に置くときは 3）
 */
export function DangerZone({ title = '危険な操作', level = 2, children, className = '' }: { title?: string; level?: 2 | 3; children: ReactNode; className?: string }) {
  const headingId = useId()
  const Heading = `h${level}` as const
  return (
    <section className={`danger-zone${className ? ` ${className}` : ''}`} aria-labelledby={headingId}>
      <div className="danger-stripe" aria-hidden="true" />
      <div className="danger-head">
        <IconAlertTriangle size={16} stroke={1.8} aria-hidden="true" />
        <Heading id={headingId} className="danger-t">{title}</Heading>
      </div>
      <div className="danger-body">{children}</div>
    </section>
  )
}

/** DangerZone の中の 1 行。左に操作名と補足、右に危険操作のボタンを並べる */
export function DangerRow({ label, note, children }: { label: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="danger-row">
      <div className="danger-row-l">
        <span className="danger-row-t">{label}</span>
        {note && <small className="danger-row-n">{note}</small>}
      </div>
      <div className="danger-row-a">{children}</div>
    </div>
  )
}
