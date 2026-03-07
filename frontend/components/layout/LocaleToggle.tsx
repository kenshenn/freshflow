'use client'

import { useState, useTransition } from 'react'

function getLocale() {
  if (typeof document === 'undefined') return 'en'
  const match = document.cookie.split(';').find(c => c.trim().startsWith('locale='))
  return match?.split('=')?.[1] ?? 'en'
}

export default function LocaleToggle() {
  const [locale,  setLocale]  = useState(getLocale)
  const [pending, startTransition] = useTransition()

  function toggle() {
    const next = locale === 'en' ? 'ms' : 'en'
    document.cookie = `locale=${next};path=/;max-age=${60 * 60 * 24 * 365}`
    setLocale(next)
    startTransition(() => window.location.reload())
  }

  return (
    <button
      onClick={toggle}
      disabled={pending}
      className="text-xs font-medium text-gray-500 hover:text-gray-900 flex items-center gap-1 px-2 py-1 rounded-md hover:bg-gray-100 transition-colors disabled:opacity-50"
      title={locale === 'en' ? 'Switch to Bahasa Malaysia' : 'Switch to English'}
    >
      {locale === 'en' ? 'BM' : 'EN'}
    </button>
  )
}
