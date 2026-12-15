import { useEffect, useRef, useState, type JSX } from 'react'
import brandIcon from '../../../../build/icon.svg'
import type { RuntimeStatus } from '../../../shared/api'
import type { Workspace } from '../lib/store'

interface Props {
  workspaces: Workspace[]
  activeWorkspaceId: string
  activeConversationId: string | null
  runtime: RuntimeStatus
  onSelectWorkspace: (id: string) => void
  onNewWorkspace: () => void
  onRenameWorkspace: (id: string, name: string) => void
  onSelectConversation: (id: string) => void
  onNewConversation: (workspaceId: string) => void
  onDeleteConversation: (id: string) => void
  onOpenSettings: () => void
}

function runtimeText(status: RuntimeStatus): string {
  if (status.state === 'ready') return '就绪'
  if (status.state === 'error') return '错误'
  return '启动中'
}

export default function Sidebar(props: Props): JSX.Element {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ [props.activeWorkspaceId]: true })
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const cancelRename = useRef(false)

  useEffect(() => {
    setExpanded((prev) => ({ ...prev, [props.activeWorkspaceId]: true }))
  }, [props.activeWorkspaceId])

  function toggle(id: string): void {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  function startRename(workspace: Workspace): void {
    cancelRename.current = false
    setRenamingId(workspace.id)
    setDraftName(workspace.name)
  }

  function commitRename(): void {
    if (cancelRename.current) {
      cancelRename.current = false
      setRenamingId(null)
      return
    }
    if (!renamingId) return
    const name = draftName.trim()
    if (name) props.onRenameWorkspace(renamingId, name)
    setRenamingId(null)
  }

  function cancelRenameEdit(): void {
    cancelRename.current = true
    setRenamingId(null)
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <img className="brand-mark" src={brandIcon} alt="" />
        <span className="brand-name">MathModel Studio</span>
      </div>

      <div className="sidebar-section grow">
        <div className="sidebar-head">
          <span>工作区</span>
          <button className="icon" type="button" title="新建工作区" aria-label="新建工作区" onClick={props.onNewWorkspace}>+</button>
        </div>
        <div className="sidebar-list tree">
          {props.workspaces.map((workspace) => {
            const open = Boolean(expanded[workspace.id])
            const renaming = renamingId === workspace.id
            return (
              <div className="tree-ws" key={workspace.id}>
                <div className={`ws-row ${workspace.id === props.activeWorkspaceId ? 'active' : ''}`}>
                  <button
                    className="ws-toggle"
                    type="button"
                    onClick={() => toggle(workspace.id)}
                    title={open ? '收起' : '展开'}
                    aria-label={open ? '收起工作区' : '展开工作区'}
                  >
                    {open ? '▾' : '▸'}
                  </button>
                  {renaming ? (
                    <input
                      className="ws-name-input"
                      value={draftName}
                      autoFocus
                      onChange={(event) => setDraftName(event.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') commitRename()
                        if (event.key === 'Escape') cancelRenameEdit()
                      }}
                    />
                  ) : (
                    <button
                      className="ws-name"
                      type="button"
                      title="双击重命名"
                      onClick={() => props.onSelectWorkspace(workspace.id)}
                      onDoubleClick={() => startRename(workspace)}
                    >
                      {workspace.name}
                    </button>
                  )}
                  <span className="item-count">{workspace.conversations.length}</span>
                  <button
                    className="icon"
                    type="button"
                    title="在此工作区新对话"
                    aria-label="在此工作区新对话"
                    onClick={() => props.onNewConversation(workspace.id)}
                  >
                    +
                  </button>
                </div>
                {open && (
                  <div className="tree-convs">
                    {workspace.conversations.length === 0 && <p className="sidebar-empty indent">暂无对话</p>}
                    {workspace.conversations.map((conversation) => (
                      <div
                        key={conversation.id}
                        className={`conv-row ${conversation.id === props.activeConversationId ? 'active' : ''}`}
                      >
                        <button
                          className="conv-main"
                          type="button"
                          title={conversation.title}
                          onClick={() => props.onSelectConversation(conversation.id)}
                        >
                          <span className={`status-dot ${conversation.status}`} />
                          <span className="item-name">{conversation.title}</span>
                        </button>
                        <button
                          className="item-x"
                          type="button"
                          title="删除对话"
                          aria-label={`删除对话 ${conversation.title}`}
                          onClick={() => props.onDeleteConversation(conversation.id)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="sidebar-foot">
        <button className="ghost small" type="button" onClick={props.onOpenSettings}>设置</button>
        <span className={`pill ${props.runtime.state}`}>{runtimeText(props.runtime)}</span>
      </div>
    </aside>
  )
}
