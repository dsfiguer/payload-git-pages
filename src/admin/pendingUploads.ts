'use client'

import { type Context, createContext, useCallback, useRef, useState } from 'react'

export type PendingUpload = {
  /** The upload has ended, however it went. */
  done: () => void
  /** Whether the form the upload was started in has not been replaced since. */
  isWanted: () => boolean
}

/** Starts counting an upload; outside the editor nothing counts them. */
export const BeginUploadContext: Context<() => PendingUpload> = createContext<
  () => PendingUpload
>(() => ({ done: () => {}, isWanted: () => true }))

/**
 * The images on their way into the editor's form, which the form does not show as a change yet.
 * `dropUploads`: the form was replaced, so none of them belongs in it.
 */
export const usePendingUploads = (): {
  beginUpload: () => PendingUpload
  dropUploads: () => void
  uploading: boolean
} => {
  const formNumber = useRef(0)
  const [count, setCount] = useState(0)
  const beginUpload = useCallback((): PendingUpload => {
    const startedIn = formNumber.current
    const isWanted = (): boolean => formNumber.current === startedIn
    setCount((current) => current + 1)
    return {
      done: () => {
        if (isWanted()) {
          setCount((current) => current - 1)
        }
      },
      isWanted,
    }
  }, [])
  const dropUploads = useCallback((): void => {
    formNumber.current += 1
    setCount(0)
  }, [])
  return { beginUpload, dropUploads, uploading: count > 0 }
}
