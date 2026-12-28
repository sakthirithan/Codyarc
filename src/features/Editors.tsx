import Editor from '@monaco-editor/react'
import { useEffect, useRef } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { settings, tabs, workspace } from '../stores'
import {
  attach,
  applyLine,
  activate,
  automatic,
  check,
  closeDocs,
  position,
  run,
  session,
  type Doc,
} from '../services/editor'
import { base } from '../services/filesystem'
import { reveal } from '../services/workspace'
import { FileIcon } from '../components/FileIcon'
import { menu, tabItems } from '../commands'
export function Editors({ bright }: { bright: boolean }) {
  const { docs, active: d } = tabs(),
    s = settings(),
    busy = workspace((x) => x.busy),
    viewer = workspace((x) => x.fs?.readonly)
  const drag = useRef<Doc | null>(null)
  useEffect(() => () => attach(), [])
  useEffect(() => {
    d?.model.updateOptions({ tabSize: s.tabSize, insertSpaces: s.insertSpaces })
    document.querySelector('.tab.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [d, s.tabSize, s.insertSpaces, d?.model])
  if (!d) return null
  function select(doc: Doc) {
    activate(doc)
    run(() => check(doc))
  }
  return (
    <>
      <div className="tabbar">
        {docs.map((doc) => (
          <div
            key={doc.path}
            className={'tab ' + (doc === d ? 'selected' : '')}
            draggable
            onDragStart={() => (drag.current = doc)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (!drag.current) return
              const next = docs.filter((x) => x !== drag.current)
              next.splice(docs.indexOf(doc), 0, drag.current)
              tabs.setState({ docs: next })
              session()
            }}
            onDragEnd={() => (drag.current = null)}
            onContextMenu={(e) => {
              e.preventDefault()
              activate(doc)
              menu(tabItems, e.clientX, e.clientY)
            }}
          >
            <button
              aria-current={doc === d ? 'page' : undefined}
              title={doc.path}
              onClick={() => select(doc)}
            >
              <FileIcon path={doc.path} />
              {docs.some((x) => x !== doc && base(x.path) === base(doc.path))
                ? doc.path
                : base(doc.path)}
            </button>
            {doc.modified && (
              <span className="dirty" role="img" aria-label="Unsaved changes">
                ●
              </span>
            )}
            <button
              aria-label={'Close ' + doc.path}
              title={'Close ' + doc.path}
              onClick={() => run(() => closeDocs([doc]))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
      <div className="crumbs">
        {d.path.split('/').map((n, i, a) => (
          <button
            key={i}
            title={a.slice(0, i + 1).join('/')}
            aria-current={i === a.length - 1 ? 'page' : undefined}
            onClick={() => reveal({ path: a.slice(0, i + 1).join('/'), dir: i < a.length - 1 })}
          >
            {i > 0 && <ChevronRight size={14} />}
            {i === a.length - 1 && <FileIcon path={d.path} />}
            {n}
          </button>
        ))}
      </div>
      {d.shared && (
        <div className="sharedBar" role="status">
          <strong>{d.shared.status}</strong>
          <span>
            {d.shared.role === 'viewer'
              ? 'View only'
              : d.shared.pending
                ? 'Sync pending'
                : 'Shared document'}
          </span>
          {d.shared.peers.map((p) => (
            <button
              key={p.id}
              aria-pressed={d.shared?.following === p.id}
              title={(d.shared?.following === p.id ? 'Stop following ' : 'Follow ') + p.name}
              aria-label={(d.shared?.following === p.id ? 'Stop following ' : 'Follow ') + p.name}
              onClick={() => d.shared?.follow(p.id)}
              className={'peerTag' + (parseInt(p.id.slice(0, 4), 16) % 6)}
            >
              <b className="peerAvatar">{Array.from(p.name)[0]?.toUpperCase()}</b>
              {p.name}
              {p.idle ? ' · idle' : ''}
            </button>
          ))}
        </div>
      )}
      <div className="flex-1 min-h-0">
        <Editor
          keepCurrentModel
          saveViewState={false}
          defaultPath={d.model.uri.toString()}
          theme={bright ? 'codyarc-light' : 'codyarc-dark'}
          options={{
            automaticLayout: true,
            padding: { top: 10 },
            scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
            readOnly: !!busy || !!(d.shared?.locked ?? viewer),
            detectIndentation: false,
            fontFamily: s.fontFamily,
            fontSize: s.fontSize,
            fontWeight: s.fontWeight,
            lineHeight: s.lineHeight,
            wordWrap: s.wordWrap === 'on' ? 'on' : 'off',
            lineNumbers: s.lineNumbers as 'on',
            cursorStyle: s.cursorStyle as 'line',
            renderWhitespace: s.renderWhitespace as 'all',
            minimap: { enabled: s.minimap },
            bracketPairColorization: { enabled: s.bracketColors },
            links: false,
            accessibilitySupport: 'auto',
          }}
          onMount={(ed) => {
            attach(ed)
            ed.setModel(tabs.getState().active!.model)
            ed.focus()
            function cursor() {
              tabs.getState().active?.shared?.cursor()
              const p = ed.getPosition(),
                sel = ed.getSelection()
              if (p && sel)
                position.setState({
                  line: p.lineNumber,
                  column: p.column,
                  length: ed.getModel()?.getValueLengthInRange(sel) ?? 0,
                })
            }
            applyLine()
            cursor()
            ed.onDidChangeCursorSelection(cursor)
            ed.onDidChangeModel(cursor)
            ed.onDidBlurEditorText(() => {
              const a = tabs.getState().active
              if (a && settings.getState().autoSaveMode === 'onFocusChange') automatic(a)
            })
          }}
        />
      </div>
    </>
  )
}
