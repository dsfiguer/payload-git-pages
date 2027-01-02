import { isGitPagesError } from '../errors.js'
import type { StoragePort } from './port.js'

/** Why GitHub cannot be used: no token is set, or GitHub refused the one that is. */
export type GitHubProblem = { reason: 'missing' | 'refused'; repo: string }

const problemOf = (error: unknown, repo: string): GitHubProblem | null => {
  if (!isGitPagesError(error)) {
    return null
  }
  if (error.code === 'github-token-missing') {
    return { reason: 'missing', repo }
  }
  return error.code === 'github-auth' ? { reason: 'refused', repo } : null
}

export type ReadableStorage = {
  /** Set once a read found that GitHub cannot be used: what was read is then the server's copy. */
  problem: () => GitHubProblem | null
  storage: StoragePort
}

/**
 * GitHub storage for views and other reads, for one request. Without a usable token it reads
 * `serverCopy`, the files deployed with the site, so the content can still be looked at. Commits
 * always go to GitHub: a file written to the server would be lost or overwritten by the next
 * deploy. Actions that write read from GitHub too, not through this, so they never act on a copy
 * that may be old.
 */
export const createReadableStorage = ({
  github,
  onProblem,
  repo,
  serverCopy,
}: {
  github: StoragePort
  /** Called once, with the error that made this request read the server's copy. */
  onProblem: (error: unknown) => void
  repo: string
  serverCopy: StoragePort
}): ReadableStorage => {
  let problem: GitHubProblem | null = null

  const reading = async <T>(read: (storage: StoragePort) => Promise<T>): Promise<T> => {
    if (!problem) {
      try {
        return await read(github)
      } catch (error) {
        const found = problemOf(error, repo)
        if (!found) {
          throw error
        }
        // Reads run side by side, so another one may have found it first.
        if (!problem) {
          problem = found
          onProblem(error)
        }
      }
    }
    return read(serverCopy)
  }

  return {
    problem: () => problem,
    storage: {
      commit: (input) => github.commit(input),
      historyProblem: () => Promise.resolve(problem ? 'not-connected' : null),
      kind: github.kind,
      list: (dir) => reading((storage) => storage.list(dir)),
      log: (path, limit) => reading((storage) => storage.log(path, limit)),
      read: (path, ref) => reading((storage) => storage.read(path, ref)),
      // The server's copy is a deploy, not someone's working folder: nothing there waits for a commit.
      uncommitted: () => Promise.resolve(null),
    },
  }
}
