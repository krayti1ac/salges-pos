import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const username = searchParams.get('username')?.trim()

    if (!username) {
      return NextResponse.json(
        { error: 'Username parameter required' },
        { status: 400 }
      )
    }

    const supabase = await createClient()

    // Fetch user profile from Supabase
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('username', username)
      .single()

    if (profileError || !profile) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      )
    }

    // If user is admin, authorized for all active agencies
    if (profile.role === 'admin' || profile.username.toLowerCase() === 'admin') {
      // Fetch all active agencies
      const { data: agencies, error: agenciesError } = await supabase
        .from('agencies')
        .select('id, code, name, active')
        .eq('active', true)

      if (agenciesError) {
        return NextResponse.json(
          { error: agenciesError.message },
          { status: 500 }
        )
      }

      return NextResponse.json({
        success: true,
        username: profile.username,
        userRole: profile.role,
        authorizedAgencies: agencies || [],
        isAdmin: true,
      })
    }

    // For non-admin users, get the user's default agency from profiles
    const defaultAgencyId = profile.agency_id

    let agencies: any[] = []

    if (defaultAgencyId) {
      // Fetch the agency details
      const { data: agency, error: agencyError } = await supabase
        .from('agencies')
        .select('id, code, name, active')
        .eq('id', defaultAgencyId)
        .single()

      if (!agencyError && agency) {
        agencies = [agency]
      }
    }

    return NextResponse.json({
      success: true,
      username: profile.username,
      userRole: profile.role,
      authorizedAgencies: agencies,
      isAdmin: false,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed' },
      { status: 500 }
    )
  }
}