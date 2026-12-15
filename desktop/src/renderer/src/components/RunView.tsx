import { useEffect, useRef, useState, type JSX } from 'react'
import type { DoneData, LogData } from '../../../shared/api'
import type { Conversation } from '../lib/store'

export interface PhaseView {
  label: string
  status: 'idle' | 'running' | 'ok' | 'error'
  detail?: string
}

export interface LiveRun {
  phases: Record<number, PhaseView>
  logs: LogData[]
  progress: string
  done: DoneData | null
}

export const PHASE_ROWS = [
  { id: 1, label: '题面拆解' },
  { id: 2, label: '方法选择' },
  { id: 3, label: '生成代码' },
  { id: 4, label: '运行求解' },
  { id: 5, label: '论文排版' }
]

export function initialPhases(): Record<number, PhaseView> {
  return Object.fromEntries(PHASE_ROWS.map((row) => [row.id, { label: row.label, status: 'idle' as const }]))
}

const SOURCE_LABELS: Record<string, string> = {
  questions: '拆题',
  method: '选模',
  code: '代码',
  paper: '论文'
}

interface Props {
  live?: LiveRun
  conversation: Conversation
  onOpen: (path?: string) => void
  onReveal: (path?: string) => void
}

export default function RunView({ live, conversation, onOpen, onReveal }: Props): JSX.Element {
  const done = live?.done ?? null
  const outputs = done?.outputs ?? conversation.outputs
  const picked = done?.picked ?? conversation.picked
  const sources = done?.sources ?? conversation.sources
  const seconds = done?.seconds ?? conversation.seconds
  const error = done?.error ?? conversation.error
  const cancelled = Boolean(done?.cancelled) || error === '已取消'
  const failed = (done ? !done.ok : conversation.status === 'error') && !cancelled
  const running = conversation.status === 'running' && !done
  const [image, setImage] = useState<string | null>(null)
  const [follow, setFollow] = useState(true)
  const logRef = useRef<HTMLDivElement>(null)
  const followRef = useRef(true)

  useEffect(() => {
    const path = outputs?.png
    if (!path) {
      setImage(null)
      return
    }
    let alive = true
    void window.studio.artifacts.image(path).then((url) => {
      if (alive) setImage(url)
    })
    return () => {
      alive = false
    }
  }, [outputs?.png])

  useEffect(() => {
    followRef.current = true
    setFollow(true)
  }, [conversation.id])

  useEffect(() => {
    const element = logRef.current
    if (element && followRef.current) element.scrollTop = element.scrollHeight
  }, [live?.logs, live?.progress])

  function onLogScroll(): void {
    const element = logRef.current
    if (!element) return
    const near = element.scrollHeight - element.scrollTop - element.clientHeight < 24
    followRef.current = near
    setFollow(near)
  }

  function jumpToBottom(): void {
    followRef.current = true
    setFollow(true)
    const element = logRef.current
    if (element) element.scrollTop = element.scrollHeight
  }

  return (
    <div className="run">
      {live && (
        <>
          <ol className="phases">
            {PHASE_ROWS.map((row) => {
              const view = live.phases[row.id] ?? { label: row.label, status: 'idle' as const }
              return (
                <li className={`phase ${view.status}`} key={row.id}>
                  <span className="phase-dot" />
                  <span className="phase-label">{view.label}</span>
                  <span className="phase-detail">{view.detail ?? ''}</span>
                </li>
              )
            })}
          </ol>
          <div className="log-wrap">
            <div className="log" ref={logRef} onScroll={onLogScroll}>
              {live.logs.map((line, index) => (
                <div className={`log-line ${line.level}`} key={index}>{line.text}</div>
              ))}
              {live.progress && <div className="log-progress">{live.progress}</div>}
            </div>
            {!follow && (
              <button className="log-jump" type="button" onClick={jumpToBottom}>回到底部</button>
            )}
          </div>
        </>
      )}

      {(outputs || failed || cancelled) && (
        <div className="result">
          <div className={`result-head ${cancelled ? 'cancelled' : failed ? 'error' : 'ok'}`}>
            <strong>{running ? '运行中' : cancelled ? '已取消' : failed ? '运行失败' : '运行完成'}</strong>
            {seconds ? <span>{seconds}s</span> : null}
          </div>
          {picked && <p className="result-method">方法：{picked}</p>}
          {sources && (
            <div className="sources">
              {Object.entries(sources).map(([key, value]) => (
                <span key={key}>{SOURCE_LABELS[key] ?? key}：{value}</span>
              ))}
            </div>
          )}
          {image && <img className="figure" src={image} alt="求解图" />}
          {outputs?.paperError && <p className="hint">{outputs.paperError}</p>}
          {failed && error && <p className="banner error">{error}</p>}
          {cancelled && <p className="hint">本次运行已取消，没有生成完整交付物。</p>}
          <div className="buttons">
            <button className="ghost" type="button" onClick={() => onOpen(outputs?.paperPdf)} disabled={!outputs?.paperPdf}>打开 PDF</button>
            <button className="ghost" type="button" onClick={() => onOpen(outputs?.paperDocx)} disabled={!outputs?.paperDocx}>打开 Word</button>
            <button className="ghost" type="button" onClick={() => onReveal(outputs?.dir)} disabled={!outputs?.dir}>结果文件夹</button>
          </div>
        </div>
      )}
    </div>
  )
}
