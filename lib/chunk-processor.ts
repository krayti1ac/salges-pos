/**
 * Gestionnaire de traitement et planification par lots (Multi-part Chunking & Task Scheduling)
 * Inspiré de l'architecture de flux de données YCOM
 */

export interface ChunkOptions {
  chunkSize?: number       // Nombre d'éléments par lot (défaut: 200)
  delayMs?: number         // Délai de respiration entre les lots (défaut: 25ms)
  maxRetries?: number      // Nombre de tentatives en cas d'erreur transitoire (défaut: 2)
}

export interface ChunkProgress {
  currentChunk: number
  totalChunks: number
  processedCount: number
  totalCount: number
  percent: number
  sessionId: string
}

export interface ChunkExecutionResult<R> {
  success: boolean
  totalProcessed: number
  totalCount: number
  results: R[]
  errors: Array<{ chunkIndex: number; error: string }>
  sessionId: string
}

/**
 * Exécute une opération asynchrone par lots découpés (Multi-part chunking)
 * pour éviter les dépassements de mémoire, timeouts (504) et limites de payload (413).
 */
export async function executeInChunks<T, R>(
  items: T[],
  chunkAction: (chunk: T[], chunkIndex: number, sessionId: string) => Promise<R>,
  onProgress?: (progress: ChunkProgress) => void,
  options: ChunkOptions = {}
): Promise<ChunkExecutionResult<R>> {
  const chunkSize = options.chunkSize && options.chunkSize > 0 ? options.chunkSize : 200
  const delayMs = options.delayMs !== undefined ? options.delayMs : 25
  const maxRetries = options.maxRetries !== undefined ? options.maxRetries : 2
  const sessionId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `session-${Date.now()}`

  const totalCount = items.length
  if (totalCount === 0) {
    return {
      success: true,
      totalProcessed: 0,
      totalCount: 0,
      results: [],
      errors: [],
      sessionId,
    }
  }

  const totalChunks = Math.ceil(totalCount / chunkSize)
  const results: R[] = []
  const errors: Array<{ chunkIndex: number; error: string }> = []
  let totalProcessed = 0

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * chunkSize
    const end = Math.min(start + chunkSize, totalCount)
    const chunk = items.slice(start, end)

    let attempt = 0
    let chunkSuccess = false
    let lastError: unknown = null

    while (attempt <= maxRetries && !chunkSuccess) {
      try {
        const res = await chunkAction(chunk, chunkIndex, sessionId)
        results.push(res)
        chunkSuccess = true
        totalProcessed += chunk.length
      } catch (err) {
        attempt++
        lastError = err
        if (attempt <= maxRetries) {
          const backoff = delayMs * Math.pow(2, attempt) + 50
          await new Promise((resolve) => setTimeout(resolve, backoff))
        }
      }
    }

    if (!chunkSuccess) {
      const errMsg = lastError instanceof Error ? lastError.message : String(lastError || 'Erreur inconnue')
      errors.push({ chunkIndex, error: errMsg })
    }

    if (onProgress) {
      onProgress({
        currentChunk: chunkIndex + 1,
        totalChunks,
        processedCount: totalProcessed,
        totalCount,
        percent: Math.round((totalProcessed / totalCount) * 100),
        sessionId,
      })
    }

    if (delayMs > 0 && chunkIndex < totalChunks - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }

  return {
    success: errors.length === 0,
    totalProcessed,
    totalCount,
    results,
    errors,
    sessionId,
  }
}
