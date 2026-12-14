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

    // For non-admin users, fetch ALL agencies assigned to this user from user_agencies table
    const { data: userAgencies, error: userAgenciesError } = await supabase
      .from('user_agencies')
      .select('agency_id, can_edit, can_view')
      .eq('user_id', profile.id)

    if (userAgenciesError) {
      return NextResponse.json(
        { error: userAgenciesError.message },
        { status: 500 }
      )
    }

    // Fetch agency details for all assigned agencies
    const agencyIds = userAgencies?.map((ua: any) => ua.agency_id) || []
    
    let agencies: any[] = []
    if (agencyIds.length > 0) {
      const { data: agencyDetails, error: agencyDetailsError } = await supabase
        .from('agencies')
        .select('id, code, name, active')
        .in('id', agencyIds)

      if (agencyDetailsError) {
        return NextResponse.json(
          { error: agencyDetailsError.message },
          { status: 500 }
        )
      }

      agencies = agencyDetails || []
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