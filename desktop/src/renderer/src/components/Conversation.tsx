import { useEffect, useRef, useState, type DragEvent, type JSX, type KeyboardEvent } from 'react'
import type { Conversation } from '../lib/store'
import RunView, { type LiveRun } from './RunView'

interface Props {
  conversation: Conversation
  live?: LiveRun
  providerLabel: string
  runtimeReady: boolean
  onSend: (problem: string, dataPaths: string[]) => Promise<void>
  onCancel: () => void
  onOpen: (path?: string) => void
  onReveal: (path?: string) => void
  onNewConversation: () => void
}

const DATA_EXTENSIONS = ['csv', 'tsv', 'xlsx', 'docx', 'pdf', 'zip']
const MAX_ATTACHMENTS = 10

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path
}

function acceptsData(path: string): boolean {
  const name = baseName(path)
  const dot = name.lastIndexOf('.')
  return dot > 0 && DATA_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase())
}

export default function Conversation(props: Props): JSX.Element {
  const { conversation } = props
  const [problem, setProblem] = useState(conversation.problem)
  const [dataPaths, setDataPaths] = useState<string[]>(conversation.dataPaths)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [sending, setSending] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const dragDepth = useRef(0)
  const running = conversation.status === 'running'
  const idle = conversation.status === 'idle'
  const busy = running || sending

  useEffect(() => {
    setProblem(conversation.problem)
    setDataPaths(conversation.dataPaths)
  }, [conversation.id])

  useEffect(() => {
    setError(conversation.error ?? '')
  }, [conversation.id, conversation.error])

  useEffect(() => {
    const element = inputRef.current
    if (!element || busy) return
    element.focus()
  }, [conversation.id, busy])

  useEffect(() => {
    const element = inputRef.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 320)}px`
  }, [problem, conversation.id])

  async function pickProblem(): Promise<void> {
    try {
      const file = await window.studio.files.pickProblem()
      if (file) setProblem(file.text)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  function addDataPaths(paths: string[]): void {
    if (!paths.length) return
    const accepted = paths.filter(acceptsData)
    if (accepted.length < paths.length) {
      setError('已忽略不支持的文件；附件支持 CSV / TSV / XLSX / DOCX / PDF / ZIP。')
    } else {
      setError('')
    }
    setDataPaths((prev) => [...new Set([...prev, ...accepted])].slice(0, MAX_ATTACHMENTS))
  }

  async function pickData(): Promise<void> {
    try {
      const paths = await window.studio.files.pickData()
      addDataPaths(paths)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  function send(): void {
    if (busy) return
    if (problem.trim().length < 10 && dataPaths.length === 0) {
      setError('写下题目，或附加含题面的 PDF/DOCX 文件。')
      return
    }
    setError('')
    setSending(true)
    void props.onSend(problem.trim(), dataPaths).finally(() => setSending(false))
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    send()
  }

  function onDragEnter(event: DragEvent<HTMLDivElement>): void {
    if (busy || !Array.from(event.dataTransfer.types).includes('Files')) return
    dragDepth.current += 1
    setDragging(true)
  }

  function onDragLeave(): void {
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  function onDragOver(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault()
    if (!busy) event.dataTransfer.dropEffect = 'copy'
  }

  function onDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (busy) return
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => window.studio.files.pathForFile(file))
      .filter((path) => Boolean(path))
    addDataPaths(paths)
  }

  return (
    <div
      className="conversation"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {dragging && <div className="drop-overlay">松开以附加文件</div>}
      <div className="thread">
        {(conversation.problem || conversation.dataPaths.length > 0) && (
          <div className="msg user">
            {conversation.problem && <div className="msg-body">{conversation.problem}</div>}
            {conversation.dataPaths.length > 0 && (
              <div className="chips">
                {conversation.dataPaths.map((path) => (
                  <span className="chip" key={path} title={path}>{baseName(path)}</span>
                ))}
              </div>
            )}
          </div>
        )}
        {(conversation.runId || props.live || conversation.status !== 'idle') && (
          <div className="msg assistant">
            <RunView
              live={props.live}
              conversation={conversation}
              onOpen={props.onOpen}
              onReveal={props.onReveal}
            />
          </div>
        )}
        {idle && !conversation.problem && (
          <p className="thread-hint">写下赛题开始一次建模，或只附加含题面的 PDF/DOCX；一个对话对应一次完整运行。</p>
        )}
      </div>

      {idle || running ? (
        <div className="composer">
          <textarea
            className="composer-input"
            ref={inputRef}
            value={problem}
            onChange={(event) => setProblem(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="粘贴赛题；留空则用附件里的文字……（Ctrl+Enter 发送）"
            disabled={busy}
            spellCheck={false}
          />
          {dataPaths.length > 0 && (
            <div className="chips">
              {dataPaths.map((path) => (
                <span className="chip" key={path} title={path}>
                  {baseName(path)}
                  <button
                    className="chip-x"
                    type="button"
                    aria-label={`移除 ${baseName(path)}`}
                    disabled={busy}
                    onClick={() => setDataPaths((prev) => prev.filter((item) => item !== path))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="composer-bar">
            <button className="ghost small" type="button" onClick={pickProblem} disabled={busy}>导入题面</button>
            <button className="ghost small" type="button" onClick={pickData} disabled={busy}>附件</button>
            <span className="composer-provider">{props.providerLabel}</span>
            {running ? (
              <button className="danger small" type="button" onClick={props.onCancel}>取消</button>
            ) : (
              <button
                className="primary small"
                type="button"
                onClick={send}
                disabled={!props.runtimeReady || sending}
                title={props.runtimeReady ? '开始建模（Ctrl+Enter）' : '本地运行时启动中，请稍候'}
              >
                {sending ? '启动中…' : '开始建模'}
              </button>
            )}
          </div>
          {error && <p className="banner error">{error}</p>}
        </div>
      ) : (
        <div className="composer done-bar">
          <button className="ghost small" type="button" onClick={props.onNewConversation}>新对话</button>
        </div>
      )}
    </div>
  )
}
