import { createClient } from "./client"

export async function getSupabaseUser() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
}