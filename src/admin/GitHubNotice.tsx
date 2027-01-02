'use client'

import { Banner, Button, toast } from '@payloadcms/ui'
import { useRouter } from 'next/navigation.js'
import React, { useEffect, useRef, useTransition } from 'react'

import type { GitHubProblem } from '../storage/readable.js'
import type { GitPagesKey } from '../translations.js'
import { useT } from './editorText.js'

import './editor.css'

const TEXT_KEYS: Record<GitHubProblem['reason'], { fix: GitPagesKey; what: GitPagesKey }> = {
  missing: { fix: 'githubMissingFix', what: 'githubMissing' },
  refused: { fix: 'githubRefusedFix', what: 'githubRefused' },
}

/**
 * Above the list and the editor while GitHub cannot be used: what is off, what is shown instead and
 * who can fix it. "Check again" re-reads the view, which drops this notice once GitHub answers.
 */
export function GitHubNotice({ problem }: { problem: GitHubProblem }): React.JSX.Element {
  const t = useT()
  const router = useRouter()
  const [checking, startCheck] = useTransition()
  const asked = useRef(false)
  // Only reached while the problem is still there: otherwise this notice is gone by now.
  useEffect(() => {
    if (asked.current && !checking) {
      asked.current = false
      toast.info(t('githubStillOff'), { id: 'git-pages-github-still-off' })
    }
  }, [checking, t])
  const { fix, what } = TEXT_KEYS[problem.reason]
  return (
    <Banner className="pb-banner pb-github-notice">
      <span>
        <strong>{t(what)}</strong> {t('githubCopy')} {t(fix, { repo: problem.repo })}
      </span>
      <span className="pb-banner__actions">
        <Button
          buttonStyle="secondary"
          disabled={checking}
          margin={false}
          onClick={() => {
            asked.current = true
            startCheck(() => router.refresh())
          }}
          size="small"
        >
          {t('checkAgain')}
        </Button>
      </span>
    </Banner>
  )
}
