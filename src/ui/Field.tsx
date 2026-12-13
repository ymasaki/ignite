// 入力欄の見出し・補足・エラーの枠（FormField）と、中の入力欄へ渡す仕組み（useField）。見た目は styles/components/form.css。

import IconAlertCircle from '@tabler/icons-react/dist/esm/icons/IconAlertCircle.mjs'
import { createContext, isValidElement, useContext, useEffect, useId, type ReactNode, type RefObject } from 'react'

interface FieldState {
  id?: string
  label?: string
  describedBy?: string
  invalid?: boolean
  required?: boolean
  floating?: boolean
}
const FieldContext = /* @__PURE__ */ createContext<FieldState | null>(null)

/** FormField の中なら枠の名前・補足・エラーを受け取る。label は枠の外で使うときの名前（枠の中では省ける） */
export const useField = (label?: string): FieldState => ({ ...useContext(FieldContext), ...(label ? { label } : {}) })

/**
 * 見出し（FormField の label）を押したら、欄へフォーカスを移して押す。ネイティブの label が結んだボタンにする動きと同じ。
 * 名前を中身の文字から作るボタン（Select）は、label を for で結ぶと名前が見出しだけになって値が抜けるので、結ばずにこれを使う
 */
export function useLabelClick(id: string | undefined, ref: RefObject<HTMLElement | null>, disabled = false) {
  useEffect(() => {
    const el = ref.current
    if (!id || !el || disabled) return
    const root = el.getRootNode() as Document | ShadowRoot
    const label = root.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`)
    if (!label) return
    const onClick = () => {
      el.focus()
      el.click()
    }
    label.addEventListener('click', onClick)
    return () => label.removeEventListener('click', onClick)
  }, [id, ref, disabled])
}

/** input・textarea に渡す属性 */
export const fieldProps = (f: FieldState) => ({ id: f.id, 'aria-describedby': f.describedBy, 'aria-invalid': f.invalid || undefined, 'aria-required': f.required || undefined })

/**
 * 入力欄の見出し（上）・補足（hint）・エラー（error）を 1 つにまとめる枠。中に 1 つの入力の部品を置く。
 * 見出しは押すと欄へ移り、補足とエラーは読み上げで欄と一緒に読まれる。
 * group は複数の項目を選ぶ部品（RadioGroup など）のとき（見出しが 1 つの欄を指さない）。
 * floating は TextField・PasswordField・TextArea で枠内上段型のフローティングラベルにする（group では無効）
 */
export function FormField({ label, hint, error, required = false, group = false, floating, children }: { label: string; hint?: ReactNode; error?: ReactNode; required?: boolean; group?: boolean; floating?: boolean; children: ReactNode }) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined
  const childFloating = isValidElement<{ floating?: boolean }>(children) && children.props.floating === true
  const isFloating = !group && !!label && (floating ?? childFloating)
  return (
    <div className="form-field">
      {!isFloating && (
        <div className="ff-head">
          {group ? <span className="ff-label">{label}</span> : <label className="ff-label" htmlFor={id}>{label}</label>}
          {required && <span className="ff-req">必須</span>}
        </div>
      )}
      <FieldContext.Provider value={{ id: group ? undefined : id, label, describedBy, invalid: !!error, required, floating: isFloating }}>{children}</FieldContext.Provider>
      {hint && <small className="ff-hint" id={hintId}>{hint}</small>}
      {/* エラー文は即座に出し、入力欄のシェイク中に縦位置が動かないようにする */}
      {!!error && (
        <small className="ff-error" id={errorId}>
          <IconAlertCircle size={14} stroke={1.8} aria-hidden="true" />
          {error}
        </small>
      )}
    </div>
  )
}
