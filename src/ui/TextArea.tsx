// 入力欄。複数行（感想・メモなど）は .field.area、1 行（名前・区切った語の並びなど）は .field.wide。見た目は styles/components/controls.css。
// 残りの字数は出さず、上限（maxLength）で止める。FormField の中では label を省ける
import IconEye from '@tabler/icons-react/dist/esm/icons/IconEye.mjs'
import IconEyeOff from '@tabler/icons-react/dist/esm/icons/IconEyeOff.mjs'
import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react'
import { IconButton } from './Button'
import { fieldProps, useField } from './Field'

/** 枠内上段型のフローティングラベル。必須印は aria-required で伝えるため読み上げ名に含めない */
function FloatingLabel({ htmlFor, label, required }: { htmlFor: string; label: string; required?: boolean }) {
  return (
    <label className="fl-label" htmlFor={htmlFor}>
      <span className="fl-label-t">{label}</span>
      {required && <span className="ff-req" aria-hidden="true">必須</span>}
    </label>
  )
}

export function TextArea({ value, onChange, label, placeholder, maxLength, rows = 4, disabled = false, floating }: { value: string; onChange: (v: string) => void; label?: string; placeholder?: string; maxLength?: number; rows?: number; disabled?: boolean; floating?: boolean }) {
  const f = useField(label)
  const ownId = useId()
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const isFloating = (f.floating ?? !!floating) && !!f.label
  const inputId = f.id ?? (isFloating ? ownId : undefined)
  if (!isFloating) {
    return <textarea className="field area" aria-label={f.label} {...fieldProps(f)} placeholder={placeholder} maxLength={maxLength} rows={rows} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />
  }
  return (
    <div className={`fl-field fl-area${value ? ' filled' : ''}${disabled ? ' off' : ''}${f.invalid ? ' invalid' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) areaRef.current?.focus() }}>
      <textarea ref={areaRef} className="field area" {...fieldProps(f)} id={inputId} placeholder={placeholder} maxLength={maxLength} rows={rows} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />
      <FloatingLabel htmlFor={inputId!} label={f.label!} required={f.required} />
    </div>
  )
}

/**
 * 1 行の入力欄（幅いっぱい）。secret は打った文字を伏せる（トークンなど。ブラウザに覚えさせない）。
 * type・autoComplete・name・autoCapitalize は、ブラウザの自動入力と端末のキーボードに欄の種類を伝える。
 * floating を付けると枠内上段型のフローティングラベルになる
 */
export function TextField({ value, onChange, label, placeholder, maxLength, disabled = false, secret = false, floating, type = 'text', autoComplete, name, autoCapitalize }: { value: string; onChange: (v: string) => void; label?: string; placeholder?: string; maxLength?: number; disabled?: boolean; secret?: boolean; floating?: boolean; type?: 'text' | 'email' | 'tel' | 'url' } & Pick<InputHTMLAttributes<HTMLInputElement>, 'autoComplete' | 'name' | 'autoCapitalize'>) {
  const f = useField(label)
  const ownId = useId()
  const isFloating = (f.floating ?? !!floating) && !!f.label
  const inputId = f.id ?? (isFloating ? ownId : undefined)
  if (!isFloating) {
    return <input className="field wide" type={secret ? 'password' : type} autoComplete={autoComplete ?? (secret ? 'new-password' : undefined)} name={name} autoCapitalize={autoCapitalize} aria-label={f.label} {...fieldProps(f)} placeholder={placeholder} maxLength={maxLength} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />
  }
  return (
    <span className={`fl-field${value ? ' filled' : ''}`}>
      <input className="field wide" type={secret ? 'password' : type} autoComplete={autoComplete ?? (secret ? 'new-password' : undefined)} name={name} autoCapitalize={autoCapitalize} {...fieldProps(f)} id={inputId} placeholder={placeholder} maxLength={maxLength} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />
      <FloatingLabel htmlFor={inputId!} label={f.label!} required={f.required} />
    </span>
  )
}

/**
 * パスワードの欄。右端のボタンで打った文字を確かめられ、フォームを送ると伏せた形へ戻す。
 * 自動入力のために、ログインは current-password、新しいパスワードを決める欄は new-password を渡す。
 * floating を付けると枠内上段型のフローティングラベルになる
 */
export function PasswordField({ value, onChange, label, placeholder, autoComplete = 'current-password', name, maxLength, disabled = false, floating }: { value: string; onChange: (v: string) => void; label?: string; placeholder?: string; autoComplete?: 'current-password' | 'new-password'; name?: string; maxLength?: number; disabled?: boolean; floating?: boolean }) {
  const f = useField(label)
  const ownId = useId()
  const isFloating = (f.floating ?? !!floating) && !!f.label
  const inputId = f.id ?? (isFloating ? ownId : undefined)
  const [shown, setShown] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const form = input.current?.form
    if (!form) return
    const hide = () => setShown(false)
    form.addEventListener('submit', hide)
    return () => form.removeEventListener('submit', hide)
  }, [])
  return (
    <span className={`pw-field${isFloating ? ` fl-field${value ? ' filled' : ''}` : ''}`}>
      <input ref={input} className="field wide" type={shown ? 'text' : 'password'} autoComplete={autoComplete} name={name} autoCapitalize="none" spellCheck={false} aria-label={isFloating ? undefined : f.label} {...fieldProps(f)} id={inputId} placeholder={placeholder} maxLength={maxLength} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />
      {isFloating && <FloatingLabel htmlFor={inputId!} label={f.label!} required={f.required} />}
      <IconButton className="pw-toggle" label="パスワードを表示" tip={shown ? '隠す' : '表示する'} aria-pressed={shown} disabled={disabled} onClick={() => setShown(!shown)}>
        {shown ? <IconEyeOff size={16} stroke={1.8} aria-hidden="true" /> : <IconEye size={16} stroke={1.8} aria-hidden="true" />}
      </IconButton>
    </span>
  )
}
