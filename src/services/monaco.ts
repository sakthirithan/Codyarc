import { theme } from '../themes/monaco'
import * as monaco from 'monaco-editor'
import { loader } from '@monaco-editor/react'
import Core from 'monaco-editor/editor/editor.worker.js?worker'
import TS from 'monaco-editor/language/typescript/ts.worker.js?worker'
import CSS from 'monaco-editor/language/css/css.worker.js?worker'
import HTML from 'monaco-editor/language/html/html.worker.js?worker'
import JSONWorker from 'monaco-editor/language/json/json.worker.js?worker'
self.MonacoEnvironment = {
  getWorker(_, label) {
    if (['javascript', 'typescript'].includes(label)) return new TS()
    if (['css', 'scss', 'less'].includes(label)) return new CSS()
    if (['html', 'handlebars', 'razor'].includes(label)) return new HTML()
    if (label === 'json') return new JSONWorker()
    return new Core()
  },
}
monaco.editor.defineTheme('codyarc-dark', theme(false))
monaco.editor.defineTheme('codyarc-light', theme(true))
loader.config({ monaco })
export { monaco as m }
