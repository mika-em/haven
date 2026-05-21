import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT!,
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!
)

interface Subscription {
  endpoint: string
  p256dh: string
  auth: string
  remind_at: string // "HH:MM"
}

export async function GET(req: NextRequest) {
  // Protect with cron secret — Vercel sets Authorization: Bearer <CRON_SECRET>
  const auth = req.headers.get('authorization') ?? ''
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) {
    return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY not set' }, { status: 500 })
  }

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey)

  // Current UTC hour:minute — find subscriptions whose remind_at falls in this hour
  const now = new Date()
  const currentHour = now.getUTCHours().toString().padStart(2, '0')

  const { data: subs, error } = await sb
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth, remind_at')

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const toSend = (subs as Subscription[]).filter(s => {
    const [h] = (s.remind_at ?? '08:00').split(':')
    return h === currentHour
  })

  const payload = JSON.stringify({
    title: 'haven',
    body: 'your daily habits are waiting for you ✦',
    url: '/today',
  })

  const results = await Promise.allSettled(
    toSend.map(s =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload
      )
    )
  )

  const sent  = results.filter(r => r.status === 'fulfilled').length
  const failed = results.filter(r => r.status === 'rejected').length

  return NextResponse.json({ sent, failed })
}
