import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const supabase = await createClient()
    const { error } = await supabase.from('profiles').select('id').limit(1)
    
    if (error) {
      return NextResponse.json(
        { status: 'error', message: error.message },
        { status: 503 }
      )
    }
    
    return NextResponse.json(
      { status: 'ok', message: 'Supabase connecté et fonctionne' },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (error) {
    return NextResponse.json(
      { status: 'error', message: error instanceof Error ? error.message : 'Erreur inconnue' },
      { status: 503 }
    )
  }
}