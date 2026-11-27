/**
 * Client half of the launch-directory Workspace bundle.
 *
 * The Host publishes the launch directory's Workspace in the index page, so
 * this module needs no Remote call: it reads that value, waits for the Session
 * and Workspace stores the page boots with, and then opens the launch
 * Workspace instead of leaving the page in whatever Session the previous
 * launch happened to select.
 *
 * The page's own restoration owns the first navigation. This module therefore
 * acts on the outcome of that restoration rather than competing with it: once a
 * Session is retained for the main view, either it already belongs to the
 * launch Workspace (keep it, so relaunching in one project resumes it) or it
 * does not (open the launch Workspace, which the Host registered).
 */
window.__ModuleLoader__.load({
  id: 'dsh-launch-workspace',
  factory(require) {
    /** Wait this long for a restoration outcome before opening unconditionally. */
    const RESTORATION_TIMEOUT_MS = 5000

    return {
      inject: ['uiWorkspace', 'sessions', 'workspaces'],
      apply(ctx) {
        const launch = globalThis.__DSH_LAUNCH_WORKSPACE__
        if (launch === null || typeof launch !== 'object') return
        if (typeof launch.path !== 'string' || launch.path === '') return

        let settled = false
        let opening = false
        let timer

        /** The launch directory's Workspace: by id when the Host had it, else by canonical path. */
        const launchWorkspace = () => {
          const snapshot = ctx.workspaces.list.getSnapshot()
          if (snapshot === undefined || snapshot.phase !== 'ready') return undefined
          if (typeof launch.workspaceId === 'string') {
            const owned = snapshot.items.find(item => item.workspaceId === launch.workspaceId)
            if (owned !== undefined) return owned
          }
          return snapshot.items.find(item => item.path === launch.path)
        }

        const stop = () => {
          if (settled) return
          settled = true
          if (timer !== undefined) clearTimeout(timer)
        }

        const open = (workspaceId) => {
          if (opening) return
          opening = true
          ctx.uiWorkspace.openWorkspace(workspaceId).then(
            () => { opening = false },
            (error) => {
              opening = false
              console.warn('launch-workspace: opening the launch Workspace failed:', error)
            },
          )
        }

        /** Decide once the page's restoration has selected a Session. */
        const decide = () => {
          if (settled) return
          const sessions = ctx.sessions.list.getSnapshot()
          if (sessions === undefined || sessions.phase !== 'ready') return
          const target = launchWorkspace()
          if (target === undefined) return
          const current = Object.values(sessions.byId).find(summary =>
            summary.retainedBy !== undefined && (summary.retainedBy.mainView ?? 0) > 0)
          if (current === undefined) return
          stop()
          if (target.sessionIds.includes(current.id)) return
          open(target.workspaceId)
        }

        ctx.effect(() => {
          const disposers = [
            ctx.workspaces.list.subscribe(decide),
            ctx.sessions.list.subscribe(decide),
          ]
          // A page that restores no Session at all (empty history, or a refused
          // creation) never reaches `decide`; the launch Workspace is still what
          // this invocation is about.
          timer = setTimeout(() => {
            if (settled) return
            const sessions = ctx.sessions.list.getSnapshot()
            const target = launchWorkspace()
            if (sessions === undefined || sessions.phase !== 'ready' || target === undefined) return
            stop()
            open(target.workspaceId)
          }, RESTORATION_TIMEOUT_MS)
          return () => {
            stop()
            for (const dispose of disposers) dispose()
          }
        }, 'launch-workspace: launch navigation')

        decide()
      },
    }
  },
})
