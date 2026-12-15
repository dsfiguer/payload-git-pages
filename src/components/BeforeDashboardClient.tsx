'use client'
import type { ReactElement } from 'react'
import { useState } from 'react'

export const BeforeDashboardClient = (): ReactElement => {
  const [clicks, setClicks] = useState(0)

  return (
    <button onClick={() => setClicks(clicks + 1)} type="button">
      payload-git-pages client component, clicked {clicks} times
    </button>
  )
}
