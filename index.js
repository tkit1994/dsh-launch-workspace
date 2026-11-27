/**
 * Host half of the launch-directory Workspace bundle.
 *
 * `dsh web` starts in the directory the terminal was in, so that directory is
 * what this invocation is "about". The plugin registers it as a Workspace
 * (idempotent: an already owned canonical path returns the existing record)
 * and publishes the result to the page through the structured index-injection
 * table, where the Client half reads it before the app boots.
 *
 * Nothing here is per-session or per-peer: one Host process serves one launch
 * directory, and every page it renders speaks for that same launch.
 */

import { parse as parsePath } from 'node:path'

/** Cordis plugin name. */
export const name = 'launch-workspace'

/**
 * Required services: the HTTP carrier that renders the index page, and the
 * durable Workspace registry this plugin registers into.
 */
export const inject = ['webServer', 'workspaceRegistry']

/** Global property the Client half reads; rendered by the `global` row. */
const LAUNCH_WORKSPACE_GLOBAL = '__DSH_LAUNCH_WORKSPACE__'

/**
 * Register the launch directory and publish it to the page.
 * @param ctx - Cordis context carrying the injected services.
 */
export function apply(ctx) {
  // The Desktop carrier runs its Host out of the application directory, so its
  // process directory is not a project and the bundle stays inert there. Only
  // that carrier sets this variable; a terminal `dsh web` never does.
  if (process.env.DSH_PRIMARY_RUNTIME !== undefined) return

  const launchDirectory = process.cwd()
  // A filesystem root is not a project: registering `C:\` would add a Workspace
  // nobody works in, and the page would immediately open it.
  const parsed = parsePath(launchDirectory)
  if (parsed.root === launchDirectory) return

  /** Row value, replaced once the registry answers with the canonical record. */
  let published = { path: launchDirectory }

  ctx.workspaceRegistry.create(launchDirectory).then(
    (workspace) => {
      published = { path: workspace.path, workspaceId: String(workspace.id) }
    },
    (error) => {
      ctx.logger.warn(`launch-workspace: could not register ${JSON.stringify(launchDirectory)}: ${String(error)}`)
    },
  )

  // Emitted on every index render, so the row's data is read fresh at emit
  // time and a page served before registration still falls back to matching by
  // path on the Client.
  ctx.on('webserver/index-inject', (table) => {
    table.push({ kind: 'global', name: LAUNCH_WORKSPACE_GLOBAL, value: published })
  })
}
