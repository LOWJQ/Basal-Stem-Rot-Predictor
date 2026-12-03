import { useEffect, useId, useRef, useState } from 'react'
import { MessageCircle, X } from 'lucide-react'
import AgentChat from './AgentChat'

export default function ResultChat({ result, prevScan }) {
  const [isOpen, setIsOpen] = useState(false)
  const [hasOpened, setHasOpened] = useState(false)
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const launcherRef = useRef(null)
  const dialogId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (isOpen && !dialog.open) {
      dialog.showModal()
      closeRef.current.focus()
    } else if (!isOpen && dialog.open) {
      dialog.close()
      launcherRef.current.focus()
    }
  }, [isOpen])

  return (
    <>
      <div className="result-chat-toolbar">
        <button ref={launcherRef} className="button-secondary result-chat-launcher" type="button"
          aria-haspopup="dialog" aria-expanded={isOpen} aria-controls={dialogId}
          onClick={() => { setHasOpened(true); setIsOpen(true) }}>
          <MessageCircle size={18} aria-hidden="true" /> Ask about this result
        </button>
      </div>
      <dialog ref={dialogRef} id={dialogId} className="result-chat-dialog"
        aria-labelledby={`${dialogId}-title`} onClose={() => setIsOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) setIsOpen(false) }}>
        <div className="result-chat-panel">
          <div className="result-chat-panel-header">
            <h2 id={`${dialogId}-title`}>Ask about this result</h2>
            <button ref={closeRef} className="button-secondary result-chat-close" type="button"
              aria-label="Close chat" onClick={() => setIsOpen(false)}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {hasOpened ? <AgentChat result={result} prevScan={prevScan} /> : null}
        </div>
      </dialog>
    </>
  )
}
