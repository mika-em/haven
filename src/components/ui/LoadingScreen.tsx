'use client'
import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Sparkles } from 'lucide-react'

interface LoadingScreenProps {
  onDone: () => void
}

const letters = ['h', 'a', 'v', 'e', 'n']

export default function LoadingScreen({ onDone }: LoadingScreenProps) {
  const [fading, setFading] = useState(false)

  useEffect(() => {
    const t1 = setTimeout(() => setFading(true), 1800)
    const t2 = setTimeout(() => onDone(), 2300)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [onDone])

  return (
    <AnimatePresence>
      {!fading && (
        <motion.div
          key="loading"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5, ease: 'easeInOut' }}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'var(--cream)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>

            {/* Sparkle — top left, fades in with the first letter */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.7, 0.3, 0.7, 0.3] }}
              transition={{ duration: 3, times: [0, 0.15, 0.5, 0.75, 1], repeat: Infinity, ease: 'easeInOut' }}
              style={{ position: 'absolute', top: -14, left: -10, pointerEvents: 'none' }}
            >
              <Sparkles size={10} color="var(--rose)" strokeWidth={1.3} />
            </motion.div>

            {/* Sparkle — bottom right */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.5, 0.8, 0.4, 0.8] }}
              transition={{ duration: 3.4, times: [0, 0.1, 0.45, 0.7, 1], repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
              style={{ position: 'absolute', bottom: -10, right: -12, pointerEvents: 'none' }}
            >
              <Sparkles size={8} color="var(--rose)" strokeWidth={1.3} />
            </motion.div>

            {/* Letters */}
            {letters.map((letter, i) => (
              <motion.span
                key={i}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.07, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  fontFamily: 'Cormorant Garamond, serif',
                  fontStyle: 'italic',
                  fontSize: 42,
                  color: 'var(--mauve)',
                  fontWeight: 300,
                  letterSpacing: '0.06em',
                  lineHeight: 1,
                  display: 'inline-block',
                }}
              >
                {letter}
              </motion.span>
            ))}

          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
