import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

export default function RenameLandDialog({ value, onChange, onSave, onCancel, isSaving, error, returnFocusRef }) {
  const dialogRef = useRef(null)
  const inputRef = useRef(null)
  const id = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    const returnTarget = returnFocusRef.current
    dialog.showModal()
    inputRef.current.focus()
    inputRef.current.select()
    return () => {
      dialog.close()
      returnTarget?.focus()
    }
  }, [returnFocusRef])

  return (
    <dialog ref={dialogRef} className="land-rename-dialog" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={(event) => { event.preventDefault(); if (!isSaving) onCancel() }}
      onClick={(event) => { if (event.target === event.currentTarget && !isSaving) onCancel() }}>
      <form className="land-rename-panel" onSubmit={(event) => { event.preventDefault(); onSave() }}>
        <div className="land-rename-header">
          <h2 id={`${id}-title`}>Rename land</h2>
          <button className="land-rename-close" type="button" aria-label="Close rename dialog"
            disabled={isSaving} onClick={onCancel}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <p id={`${id}-description`} className="land-rename-description">
          Give this plantation or block a name you can easily recognise.
        </p>
        <div className="land-rename-field">
          <label htmlFor={`${id}-name`}>Land name</label>
          <input ref={inputRef} id={`${id}-name`} value={value} onChange={(event) => onChange(event.target.value)}
            placeholder="e.g. North Block" required maxLength={100} disabled={isSaving}
            aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
          {error ? <p id={`${id}-error`} className="land-rename-error" role="alert">{error}</p> : null}
        </div>
        <div className="land-rename-actions">
          <button className="button-secondary" type="button" disabled={isSaving} onClick={onCancel}>Cancel</button>
          <button className="button-dark" type="submit" disabled={isSaving || !value.trim()}>
            {isSaving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
