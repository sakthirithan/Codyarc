import { prepareOffline } from './services/offline'
import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Shell } from './components/Shell'
import { init } from './services/workspace'
import { listen } from './commands'
import './styles.css'
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <p role="alert">CodyArc could not render. Reload and reopen the project to check for drafts.</p>
    ) : (
      this.props.children
    )
  }
}
init().then(() => {
  listen()
  void prepareOffline()
  createRoot(document.getElementById('root')!).render(
    <Boundary>
      <Shell />
    </Boundary>,
  )
})
