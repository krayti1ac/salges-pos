import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getCandidateFilePaths, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'

function getClientFilePaths() {
  return getCandidateFilePaths('shared-clients-data.json', 'lib/data/ms_access_clients.json')
}

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const paths = getClientFilePaths()
    const clients = await readJsonSafely<any[]>(paths, [])

    return NextResponse.json({
      success: true,
      clients,
      count: clients.length,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to get clients' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const body = await req.json()
    const { clients, newClient } = body

    const paths = getClientFilePaths()
    let targetList: any[] = []

    if (Array.isArray(clients) && clients.length > 0) {
      targetList = clients
    } else if (newClient && newClient.id) {
      targetList = await readJsonSafely<any[]>(paths, [])
      const existingIdx = targetList.findIndex((c) => c.id === newClient.id)
      if (existingIdx >= 0) {
        targetList[existingIdx] = newClient
      } else {
        targetList.unshift(newClient)
      }
    } else {
      return NextResponse.json({ error: 'No clients or newClient provided' }, { status: 400 })
    }

    for (const p of paths) {
      await writeJsonAtomically(p, targetList)
    }

    return NextResponse.json({ success: true, count: targetList.length })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to save clients' }, { status: 500 })
  }
}
